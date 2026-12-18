const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {memoria}=require('./helpers/prestacao-memory');
const {pagarComissoesEmLote,migrarRepassesParaBruto}=require('../lib/comissoes-cambista');
const owner='aaaaaaaaaaaaaaaaaaaaaaaa',other='bbbbbbbbbbbbbbbbbbbbbbbb';
const ids=['111111111111111111111111','222222222222222222222222','333333333333333333333333'];
function fixture(){
 const Comissao={};
 Comissao[ids[0]]={_id:ids[0],cambista_id:owner,origem:'manual',valor_venda:100,valor_comissao:30,repasse_centavos:7000,status_repasse:'pendente',status_pagamento:'retida'};
 Comissao[ids[1]]={_id:ids[1],cambista_id:owner,origem:'manual',valor_venda:50,valor_comissao:15,repasse_centavos:3500,status_repasse:'pendente',status_pagamento:'retida'};
 Comissao[ids[2]]={_id:ids[2],cambista_id:owner,origem:'online',valor_venda:1,valor_comissao:0.3,status_pagamento:'pendente'};
 const mem=memoria({Cambista:{[owner]:{_id:owner,ativo:true,pendente_repasse_centavos:10500,saldo_creditos:1498}},Comissao});
 const params={...mem,cambistaId:owner,pedidoId:randomUUID(),valorCentavos:4530,comissaoIds:ids,usuario:'adm'};
 return{mem,params,migrar:()=>migrarRepassesParaBruto(mem),pagar:patch=>pagarComissoesEmLote({...params,...patch})};
}
test('converte o exemplo de R$ 105 líquido para R$ 150 bruto e libera R$ 45 de comissão manual',async()=>{
 const f=fixture();await f.migrar();assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);assert.equal(f.mem.db.Cambista[owner].saldo_creditos,1498);
 assert.equal(f.mem.db.Comissao[ids[0]].repasse_centavos,10000);assert.equal(f.mem.db.Comissao[ids[1]].repasse_centavos,5000);
 assert.equal(f.mem.db.Comissao[ids[0]].repasse_anterior_centavos,7000);assert.equal(f.mem.db.Comissao[ids[0]].ajuste_repasse_centavos,3000);assert.equal(f.mem.db.Comissao[ids[0]].status_pagamento,'pendente');assert.ok(f.mem.db.Comissao[ids[0]].migrado_em);
 await f.migrar();assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);
});
test('acertos antigos concluídos e vendas pré-pagas não ganham dívida ou comissão retroativa',async()=>{
 const f=fixture();f.mem.db.Comissao[ids[0]].status_repasse='recebido';f.mem.db.Cambista[owner].pendente_repasse_centavos=3500;await f.migrar();assert.equal(f.mem.db.Comissao[ids[0]].status_pagamento,'retida');assert.equal(f.mem.db.Comissao[ids[0]].repasse_centavos,7000);assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,5000);assert.equal(Object.keys(f.mem.db.Comissao).length,3);
});
test('divergência ou falha de banco reverte conversão sem alterar saldo ou comissões',async()=>{
 for(const mode of ['saldo','valor','banco']){const f=fixture();if(mode==='saldo')f.mem.db.Cambista[owner].pendente_repasse_centavos=0;if(mode==='valor')f.mem.db.Comissao[ids[0]].repasse_centavos=1;if(mode==='banco')f.mem.setFailure('Comissao.update');const snapshot=structuredClone(f.mem.db);await assert.rejects(f.migrar());assert.deepEqual(f.mem.db,snapshot);}
});
test('repasse com cobrança Pix anterior aberta preserva seu contrato até o encerramento',async()=>{
 const f=fixture();f.mem.db.Comissao[ids[0]].pix_repasse_id='oldinvoice';await f.migrar();assert.equal(f.mem.db.Comissao[ids[0]].status_pagamento,'retida');assert.equal(f.mem.db.Comissao[ids[0]].repasse_centavos,7000);assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,12000);
});
test('paga R$ 45,30 de comissões manuais e online em um lote, sem alterar a dívida de R$ 150',async()=>{
 const f=fixture();await f.migrar();const r=await f.pagar();assert.equal(r.valor,45.3);assert.equal(r.quantidade,3);assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);assert.equal(Object.keys(f.mem.db.Lote).length,1);
 for(const c of Object.values(f.mem.db.Comissao)){assert.equal(c.status_pagamento,'pago');assert.equal(c.lote_pagamento_id,r.id);assert.equal(c.pago_por,'adm');assert.ok(c.pago_em);}
});
test('resposta perdida, recarga e vinte repetições confirmam o mesmo lote uma única vez',async()=>{
 const f=fixture();await f.migrar();const rs=await Promise.all(Array.from({length:20},()=>f.pagar()));assert.equal(new Set(rs.map(r=>r.id)).size,1);assert.equal(Object.keys(f.mem.db.Lote).length,1);assert.equal(rs.filter(r=>!r.jaPago).length,1);
});
test('comissões novas não são consumidas ao repetir um pagamento anterior',async()=>{
 const f=fixture();await f.migrar();await f.pagar();const novo='444444444444444444444444';f.mem.db.Comissao[novo]={_id:novo,cambista_id:owner,origem:'online',status_pagamento:'pendente',valor_comissao:1};const r=await f.pagar();assert.equal(r.valor,45.3);assert.equal(f.mem.db.Comissao[novo].status_pagamento,'pendente');
});
test('valor ou seleção alterados e documentos alheios não marcam pagamento',async()=>{
 for(const mode of ['valor','selecao','alheio','pago']){const f=fixture();await f.migrar();let patch={};if(mode==='valor')patch.valorCentavos=1;if(mode==='selecao')patch.comissaoIds=[...ids,'444444444444444444444444'];if(mode==='alheio')f.mem.db.Comissao[ids[0]].cambista_id=other;if(mode==='pago')f.mem.db.Comissao[ids[0]].status_pagamento='pago';await assert.rejects(f.pagar(patch),{status:409});assert.equal(Object.keys(f.mem.db.Lote).length,0);}
});
test('falhas no lote, na baixa ou no commit revertem o pagamento inteiro',async()=>{
 for(const fail of ['Lote.create','Comissao.update','commit']){const f=fixture();await f.migrar();f.mem.setFailure(fail);await assert.rejects(f.pagar());assert.equal(Object.keys(f.mem.db.Lote).length,0);assert.ok(Object.values(f.mem.db.Comissao).every(c=>c.status_pagamento==='pendente'));}
});
test('não paga novamente comissão retida de acerto legado',async()=>{
 const f=fixture();await assert.rejects(f.pagar(),{status:409});assert.equal(Object.keys(f.mem.db.Lote).length,0);
});
