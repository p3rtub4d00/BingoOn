const {test}=require('node:test');
const assert=require('node:assert/strict');
const {memoria}=require('./helpers/prestacao-memory');
const {migrarRepassesParaLiquido}=require('../lib/comissoes-cambista');
const {calcularAcerto}=require('../lib/acerto-semanal');
const owner='aaaaaaaaaaaaaaaaaaaaaaaa';
function fixture(){return memoria({Cambista:{[owner]:{_id:owner,pendente_repasse_centavos:15000}},Comissao:{
 a:{_id:'a',cambista_id:owner,origem:'manual',modelo_repasse:'bruto_v2',status_repasse:'pendente',status_pagamento:'pendente',repasse_centavos:10000,valor_venda:100,valor_comissao:30},
 b:{_id:'b',cambista_id:owner,origem:'manual',modelo_repasse:'bruto_v2',status_repasse:'pendente',status_pagamento:'pendente',repasse_centavos:5000,valor_venda:50,valor_comissao:15},
 c:{_id:'c',cambista_id:owner,origem:'online',status_pagamento:'pendente',valor_venda:1,valor_comissao:.30}
 }});}
test('R$ 45 manuais ficam retidos, apenas R$ 0,30 continuam a receber, repasse líquido R$ 104,70',async()=>{
 const f=fixture();await migrarRepassesParaLiquido(f);
 assert.equal(f.db.Cambista[owner].pendente_repasse_centavos,10500);
 assert.equal(f.db.Comissao.a.status_pagamento,'retida');assert.equal(f.db.Comissao.b.status_pagamento,'retida');
 const contas=Object.values(f.db.Comissao);assert.equal(contas.filter(c=>c.status_pagamento==='pendente').reduce((s,c)=>s+c.valor_comissao,0),.30);
 assert.deepEqual(calcularAcerto(contas),{repasse:10500,comissao:30,liquido:10470});
 await migrarRepassesParaLiquido(f);assert.equal(f.db.Cambista[owner].pendente_repasse_centavos,10500);
});
test('Pix aberto mantém contrato; após cancelamento a conversão pode acontecer',async()=>{
 const f=fixture();f.db.Comissao.a.pix_repasse_id='pix';await migrarRepassesParaLiquido(f);
 assert.equal(f.db.Comissao.a.status_pagamento,'pendente');assert.equal(f.db.Cambista[owner].pendente_repasse_centavos,13500);
 delete f.db.Comissao.a.pix_repasse_id;await migrarRepassesParaLiquido(f);assert.equal(f.db.Cambista[owner].pendente_repasse_centavos,10500);
});
test('repasse bruto já recebido preserva comissão realmente devida e não altera saldo',async()=>{
 const f=fixture();f.db.Comissao.a.status_repasse='recebido';f.db.Cambista[owner].pendente_repasse_centavos=5000;
 await migrarRepassesParaLiquido(f);assert.equal(f.db.Comissao.a.status_pagamento,'pendente');assert.equal(f.db.Cambista[owner].pendente_repasse_centavos,3500);
});
test('falha de gravação reverte comissão e saldo da mesma transação',async()=>{
 const f=fixture();f.setFailure('Comissao.update');await assert.rejects(migrarRepassesParaLiquido(f));assert.equal(f.db.Cambista[owner].pendente_repasse_centavos,15000);assert.equal(f.db.Comissao.a.status_pagamento,'pendente');
});
test('migrações concorrentes não descontam comissão em duplicidade',async()=>{
 const f=fixture();await Promise.all(Array.from({length:10},()=>migrarRepassesParaLiquido(f)));assert.equal(f.db.Cambista[owner].pendente_repasse_centavos,10500);
});
