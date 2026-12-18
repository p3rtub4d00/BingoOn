const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {realizarVendaCambista}=require('../lib/venda-cambista');
const {receberRepasse,percentual,valores}=require('../lib/prestacao-cambista');
function setup({limite=0,ativo=true,fail,retry=false}={}){
    const db={c:{_id:'seller',ativo,pendente_repasse_centavos:0,limite_repasse_centavos:limite,saldo_creditos:250},vendas:{},comissoes:{}};
    let queue=Promise.resolve(),tries=0;
    const query=fn=>({then:(ok,bad)=>Promise.resolve(fn(db)).then(ok,bad),session:s=>Promise.resolve(fn(s.db))});
    const mongoose={connection:{transaction:async cb=>{
        const before=queue;let unlock;queue=new Promise(r=>{unlock=r;});await before;
        try{while(true){const state=structuredClone(db),session={db:state};const result=await cb(session);if(fail==='commit')throw Error('commit failed');if(retry&&tries++===0)continue;Object.assign(db,state);return result;}}finally{unlock();}
    }}};
    const Cambista={findOneAndUpdate:async(f,u,{session})=>{
        const c=session.db.c;assert.equal(f._id,c._id);
        if(f.ativo===true&&!c.ativo)return null;
        const delta=u.$inc.pendente_repasse_centavos;
        if(f.$expr&&c.limite_repasse_centavos&&c.pendente_repasse_centavos+delta>c.limite_repasse_centavos)return null;
        if(f.pendente_repasse_centavos&&c.pendente_repasse_centavos<f.pendente_repasse_centavos.$gte)return null;
        c.pendente_repasse_centavos+=delta;return c;
    }};
    const Venda={findById:id=>query(state=>state.vendas[id]||null),create:async([d],{session})=>{
        if(fail==='venda')throw Error('venda failed');if(session.db.vendas[d._id])throw Object.assign(Error('duplicate'),{code:11000});session.db.vendas[d._id]=d;return[d];
    }};
    const Comissao={findById:id=>query(state=>state.comissoes[id]||null),create:async([d],{session})=>{
        if(fail==='comissao')throw Error('comissao failed');session.db.comissoes[d._id]=d;return[d];
    },updateOne:async(f,u,{session})=>{
        if(fail==='repasse')throw Error('repasse failed');const c=session.db.comissoes[f._id];if(!c||c.status_repasse!==f.status_repasse)return{modifiedCount:0};Object.assign(c,u.$set);return{modifiedCount:1};
    }};
    let card=0;
    const params={mongoose,Cambista,Venda,Comissao,cambistaId:'seller',pedidoId:randomUUID(),quantidade:2,nome:' Cliente ',telefone:'69999999999',precoCartela:5,comissaoBp:3000,obterRodada:()=>522,gerarDadosCartela:r=>({s_id:r,c_id:'card'+(++card)})};
    const receber=id=>receberRepasse({mongoose,Cambista,Comissao,id,usuario:'admin'});
    return {db,params,receber};
}
test('venda sem créditos gera comissão retida e repasse integral na mesma transação',async()=>{
    const f=setup();f.db.c.saldo_creditos=0;const r=await realizarVendaCambista(f.params);
    assert.equal(r.comissao,3);assert.equal(r.repasse,10);assert.equal(f.db.c.pendente_repasse_centavos,1000);assert.equal(f.db.c.saldo_creditos,0);
    const c=Object.values(f.db.comissoes)[0];assert.equal(c.status_pagamento,'pendente');assert.equal(c.status_repasse,'pendente');assert.equal(c.venda_id,r.vendaId);assert.equal(c.comissao_bp,3000);
});
test('mudança de porcentagem não altera vendas existentes ou respostas repetidas',async()=>{
    const f=setup();const first=await realizarVendaCambista(f.params);const again=await realizarVendaCambista({...f.params,comissaoBp:2000,precoCartela:100,obterRodada:()=>{throw Error('rodada mudou');}});
    assert.equal(again.jaRegistrada,true);assert.deepEqual(again.cartelas,first.cartelas);assert.equal(again.comissao,3);
    const next=await realizarVendaCambista({...f.params,pedidoId:randomUUID(),comissaoBp:2000});assert.equal(next.comissao,2);assert.equal(next.repasse,10);assert.equal(f.db.c.pendente_repasse_centavos,2000);
});
test('trinta repetições simultâneas geram uma venda, uma comissão e uma dívida',async()=>{
    const f=setup();const r=await Promise.all(Array.from({length:30},()=>realizarVendaCambista(f.params)));
    assert.equal(Object.keys(f.db.vendas).length,1);assert.equal(Object.keys(f.db.comissoes).length,1);assert.equal(f.db.c.pendente_repasse_centavos,1000);assert.equal(new Set(r.map(x=>x.vendaId)).size,1);
});
test('mesma chave com comprador ou quantidade diferentes é rejeitada sem alterar a dívida',async()=>{
    const f=setup();await realizarVendaCambista(f.params);await assert.rejects(realizarVendaCambista({...f.params,nome:'Outro'}),{status:409});assert.equal(f.db.c.pendente_repasse_centavos,1000);
});
test('vendas concorrentes não ultrapassam o limite e comissão não é descontada do repasse integral',async()=>{
    const f=setup({limite:3000});const r=await Promise.allSettled(Array.from({length:20},()=>realizarVendaCambista({...f.params,pedidoId:randomUUID()})));
    assert.equal(r.filter(x=>x.status==='fulfilled').length,3);assert.equal(f.db.c.pendente_repasse_centavos,3000);assert.equal(Object.keys(f.db.comissoes).length,3);
});
test('limite zero permite vendas sem limite, preservando créditos legados',async()=>{
    const f=setup();for(let i=0;i<5;i++)await realizarVendaCambista({...f.params,pedidoId:randomUUID()});assert.equal(f.db.c.pendente_repasse_centavos,5000);assert.equal(f.db.c.saldo_creditos,250);
});
test('cambista inativo ou sorteio especial não registram dívida, cartelas ou comissão',async()=>{
    for(const opt of [{ativo:false},{}]){const f=setup(opt);if(opt.ativo!==false)f.params.obterRodada=()=>null;await assert.rejects(realizarVendaCambista(f.params),{status:400});assert.equal(f.db.c.pendente_repasse_centavos,0);assert.equal(Object.keys(f.db.vendas).length,0);}
});
test('falha na venda, comissão ou commit reverte todos os lançamentos',async()=>{
    for(const fail of ['venda','comissao','commit']){const f=setup({fail});await assert.rejects(realizarVendaCambista(f.params));assert.equal(f.db.c.pendente_repasse_centavos,0);assert.equal(Object.keys(f.db.vendas).length,0);assert.equal(Object.keys(f.db.comissoes).length,0);}
});
test('retry de transação não duplica dívida ou comissão',async()=>{
    const f=setup({retry:true});await realizarVendaCambista(f.params);assert.equal(f.db.c.pendente_repasse_centavos,1000);assert.equal(Object.keys(f.db.comissoes).length,1);
});
test('valida quantidade, dados, preço, porcentagem e identificação antes da venda',async()=>{
    for(const patch of [{quantidade:0},{quantidade:1.5},{quantidade:101},{quantidade:'1'},{nome:''},{nome:{}},{telefone:{}},{precoCartela:0},{precoCartela:Infinity},{comissaoBp:10001},{pedidoId:undefined}]){const f=setup();await assert.rejects(realizarVendaCambista({...f.params,...patch}));assert.equal(f.db.c.pendente_repasse_centavos,0);assert.equal(Object.keys(f.db.vendas).length,0);}
});
test('comissões de zero e cem por cento preservam soma em centavos',async()=>{
    assert.deepEqual(valores(101,0),{comissao:0,repasse:101});assert.deepEqual(valores(101,10000),{comissao:101,repasse:0});assert.deepEqual(valores(101,3333),{comissao:34,repasse:67});
    const f=setup();const r=await realizarVendaCambista({...f.params,comissaoBp:10000});assert.equal(r.repasse,10);assert.equal(Object.values(f.db.comissoes)[0].status_repasse,'pendente');
});
test('configuração percentual aceita casas decimais e rejeita valores fora de faixa',()=>{
    assert.equal(percentual('12.34'),1234);assert.equal(percentual(0),0);assert.equal(percentual(100),10000);for(const n of [-1,101,'',null,{},true,NaN,Infinity,'1.111'])assert.throws(()=>percentual(n));
});
test('confirmação repetida de repasse faz uma única baixa e registra responsável',async()=>{
    const f=setup();await realizarVendaCambista(f.params);const id=Object.keys(f.db.comissoes)[0];const results=await Promise.all(Array.from({length:20},()=>f.receber(id)));
    assert.equal(results.filter(x=>!x.jaRecebido).length,1);assert.equal(f.db.c.pendente_repasse_centavos,0);assert.equal(f.db.comissoes[id].status_repasse,'recebido');assert.equal(f.db.comissoes[id].recebido_por,'admin');assert.ok(f.db.comissoes[id].recebido_em);
});
test('acerto libera limite para nova venda sem compensar comissão online',async()=>{
    const f=setup({limite:1000});await realizarVendaCambista(f.params);await assert.rejects(realizarVendaCambista({...f.params,pedidoId:randomUUID()}));await f.receber(Object.keys(f.db.comissoes)[0]);await realizarVendaCambista({...f.params,pedidoId:randomUUID()});assert.equal(f.db.c.pendente_repasse_centavos,1000);
});
test('falha na baixa do repasse reverte diminuição do saldo pendente',async()=>{
    const f=setup({fail:'repasse'});await realizarVendaCambista(f.params);const id=Object.keys(f.db.comissoes)[0];await assert.rejects(f.receber(id));assert.equal(f.db.c.pendente_repasse_centavos,1000);assert.equal(f.db.comissoes[id].status_repasse,'pendente');
});
test('saldo divergente, documento online ou inexistente não permitem baixa manual',async()=>{
    for(const mode of ['saldo','online','missing']){const f=setup();await realizarVendaCambista(f.params);const id=Object.keys(f.db.comissoes)[0];if(mode==='saldo')f.db.c.pendente_repasse_centavos=0;if(mode==='online')f.db.comissoes[id].origem='online';if(mode==='missing')delete f.db.comissoes[id];await assert.rejects(f.receber(id));}
});
