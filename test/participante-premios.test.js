const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {vincularPresenciaisPorTelefone,hashAcesso,podeAcessarVenda}=require('../lib/acesso-cartelas');
const source=fs.readFileSync(require.resolve('../public/script.js'),'utf8');
function consulta(resposta){
 let click,resultado,telefoneEnviado;const alertas=[];
 const btn={disabled:false,textContent:'Ver cartelas'},premios={disabled:false,addEventListener:(_,fn)=>click=fn};
 const scope={btnChecarPremios:premios,btnRecuperar:btn,inputTelefoneRecuperar:{value:'+55 (69) 99969-5779'},socket:{emit:(event,data,cb)=>{telefoneEnviado=data.telefone;cb(resposta);}},sessionStorage:{setItem(){}},criarModalPremios:p=>resultado=p,alert:m=>alertas.push(m),setTimeout,clearTimeout};
 const a=source.indexOf('    if (btnChecarPremios && inputTelefoneRecuperar');const b=source.indexOf('\n    }',a)+6;
 vm.runInNewContext(source.slice(a,b),scope);
 return {click,btn,premios,alertas,get resultado(){return resultado;},get telefone(){return telefoneEnviado;}};
}
test('consulta de prêmios usa telefone normalizado e libera ambos os botões ao terminar',async()=>{
 const f=consulta({success:true,premios:[{premio:'Linha',valor_premio:50,status_pagamento:'Pendente'}]});await f.click();
 assert.equal(f.telefone,'69999695779');assert.equal(f.resultado[0].valor_premio,50);assert.equal(f.btn.disabled,false);assert.equal(f.premios.disabled,false);assert.equal(f.premios.textContent,'Ver meus prêmios');
});
test('sem prêmio abre resultado vazio e erro permite tentar novamente',async()=>{
 const f=consulta({success:false});await f.click();assert.equal(f.resultado.length,0);
 const g=consulta({success:false,message:'Consulta indisponível'});await g.click();assert.deepEqual(g.alertas,['Consulta indisponível']);assert.equal(g.premios.disabled,false);
});
test('consulta direta por telefone vincula somente compras presenciais regulares',async()=>{
 const docs=[{tipo_venda:'Manual',tipo_sorteio:'regular'},{tipo_venda:'Cambista',tipo_sorteio:'regular'},{tipo_venda:'Online',tipo_sorteio:'regular'},{tipo_venda:'Online',tipo_sorteio:'especial_agendado'}].map(d=>({...d,telefone:'69999695779'}));
 const token='a'.repeat(64);
 const Venda={updateMany:async(q,u)=>{for(const d of docs)if(q.telefone.test(d.telefone)&&q.tipo_venda.$in.includes(d.tipo_venda)&&q.tipo_sorteio===d.tipo_sorteio)d.acessos_hashes=[u.$addToSet.acessos_hashes];}};
 await vincularPresenciaisPorTelefone(Venda,'(69) 99969-5779',token);
 assert.equal(podeAcessarVenda(docs[0],token),true);assert.equal(podeAcessarVenda(docs[1],token),true);assert.equal(podeAcessarVenda(docs[2],token),false);assert.equal(podeAcessarVenda(docs[3],token),false);
 await assert.rejects(vincularPresenciaisPorTelefone(Venda,'69999695779','invalid'),{status:403});
});
