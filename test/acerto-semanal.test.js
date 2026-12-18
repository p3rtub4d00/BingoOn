const {test}=require('node:test');
const assert=require('node:assert/strict');
const {calcularAcerto,semanaDe,resumirSemanas}=require('../lib/acerto-semanal');
const {fixture,owner,ids}=require('./repasse-pix.test');
const stamp=new Date('2026-12-18T01:00:00Z');
function weekly(){
 const f=fixture();
 for(const c of Object.values(f.mem.db.Comissao))c.timestamp=stamp;
 const id='333333333333333333333333';
 f.mem.db.Comissao[id]={_id:id,cambista_id:owner,origem:'online',valor_venda:1,valor_comissao:0.30,status_pagamento:'pendente',timestamp:stamp};
 return {...f,online:id};
}
test('semana local começa segunda, incluindo virada de ano e domingo após meia-noite UTC',()=>{
 assert.equal(semanaDe('2026-12-21T02:00:00Z'),'2026-12-14');
 assert.equal(semanaDe('2026-12-21T04:00:00Z'),'2026-12-21');
 assert.equal(semanaDe('2027-01-01T12:00:00Z'),'2026-12-28');
});
test('comissões retidas e já pagas não são descontadas duas vezes',()=>{
 assert.deepEqual(calcularAcerto([{origem:'manual',status_repasse:'pendente',repasse_centavos:10500,status_pagamento:'retida',valor_comissao:45},{origem:'online',status_pagamento:'pendente',valor_comissao:.30}]),{repasse:10500,comissao:30,liquido:10470});
});
test('acerto semanal soma todas as vendas sem seleção e gera R$ 104,70, sem baixa antecipada',async()=>{
 const f=weekly();const r=await f.gestor.gerar(owner,undefined,'cambista@example.com','2026-12-14');
 assert.equal(r.valor,104.70);assert.equal(r.comissaoCompensada,45.30);assert.equal(r.quantidade,3);
 assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);
 assert.ok(Object.values(f.mem.db.Comissao).every(c=>c.status_pagamento==='pendente'));
});
test('confirmação repetida quita vendas e comissões somente do snapshot do acerto',async()=>{
 const f=weekly(),r=await f.gestor.gerar(owner,undefined,'cambista@example.com','2026-12-14');
 const id='444444444444444444444444';f.mem.db.Comissao[id]={_id:id,cambista_id:owner,origem:'manual',status_repasse:'pendente',repasse_centavos:1000,status_pagamento:'pendente',valor_comissao:3,timestamp:stamp};
 f.mem.db.Cambista[owner].pendente_repasse_centavos+=1000;
 f.pay(r.pagamentoId);await Promise.all(Array.from({length:10},()=>f.gestor.webhook(r.pagamentoId)));
 assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,1000);
 for(const id of [...ids,f.online])assert.equal(f.mem.db.Comissao[id].status_pagamento,'pago');
 assert.equal(f.mem.db.Comissao[id].status_pagamento,'pendente');
 assert.equal(f.mem.db.Comissao[id].status_repasse,'pendente');
});
test('cancelamento libera também comissões online sem quitá-las',async()=>{
 const f=weekly(),r=await f.gestor.gerar(owner,undefined,'cambista@example.com','2026-12-14');
 await f.gestor.cancelar(owner,r.id);
 assert.ok(Object.values(f.mem.db.Comissao).every(c=>!c.pix_repasse_id&&c.status_pagamento==='pendente'));
});
test('comissão reservada não pode ser paga pelo fluxo administrativo em paralelo',async()=>{
 const {pagarComissoesEmLote}=require('../lib/comissoes-cambista');const {confirmarComissaoPaga}=require('../lib/confirmar-comissao-paga');
 const f=weekly();await f.gestor.gerar(owner,undefined,'cambista@example.com','2026-12-14');
 await assert.rejects(confirmarComissaoPaga({...f.mem,id:f.online}),{status:409});
 await assert.rejects(pagarComissoesEmLote({...f.mem,cambistaId:owner,pedidoId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',comissaoIds:[f.online],valorCentavos:30,usuario:'admin'}),{status:409});
});
test('saldo a receber e saldo zero aparecem no resumo e não geram cobrança Pix',async()=>{
 const f=weekly();f.mem.db.Comissao[f.online].valor_comissao=200;
 const semanas=await f.gestor.semanas(owner);assert.equal(semanas[0].aReceber,95);assert.equal(semanas[0].aRepassar,0);
 await assert.rejects(f.gestor.gerar(owner,undefined,'cambista@example.com','2026-12-14'),{status:409});assert.equal(f.orders.size,0);
 assert.equal(resumirSemanas([{timestamp:stamp,origem:'online',status_pagamento:'pendente',valor_comissao:0}])[0].aRepassar,0);
});
test('falha na baixa semanal reverte saldo e ambas as origens de comissão',async()=>{
 const f=weekly(),r=await f.gestor.gerar(owner,undefined,'cambista@example.com','2026-12-14');f.pay(r.pagamentoId);f.mem.setFailure('Comissao.update');
 await assert.rejects(f.gestor.webhook(r.pagamentoId));assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);assert.equal(f.mem.db.Invoice[r.id].estado,'aberto');
 assert.ok(Object.values(f.mem.db.Comissao).every(c=>c.status_pagamento==='pendente'));
});
