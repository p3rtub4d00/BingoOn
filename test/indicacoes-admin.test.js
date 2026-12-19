'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {criarAdministracao}=require('../lib/indicacoes/administracao');
const {derivarChave}=require('../lib/indicacoes/contas');
const {criarProtecaoIdentidade}=require('../lib/indicacoes/identidade');
const secret='chave-de-teste-aleatoria-sem-uso-real-123456789',p=criarProtecaoIdentidade(derivarChave(secret));
const ID='a'.repeat(24),OTHER='b'.repeat(24),cpf='12345678909',phone='69912345678';
function fixture(){
 const base={_id:ID,status:'declarado',criado_em:new Date(),cpf_hash:p.cpfHash(cpf),telefone_hash:p.telefoneHash(phone),senha_hash:'NAO_EXIBIR'};
 let rows=[base,{_id:OTHER,status:'bloqueado',criado_em:new Date(),cpf_final:'09',telefone_final:'5678'}],sessionDeleted=[],logs=[];
 const match=(r,f)=>Object.entries(f).every(([k,v])=>r[k]===v);
 const Conta={countDocuments:async f=>rows.filter(r=>match(r,f)).length,find(f){const result=rows.filter(r=>match(r,f));return{select(){return this},sort(){return this},skip(){return this},limit(){return this},async lean(){return result}}},async deleteOne(f){const n=rows.length;rows=rows.filter(r=>!match(r,f));return{deletedCount:n-rows.length}}};
 const Sessao={async deleteMany(f){sessionDeleted.push(f)}};
 return {s:criarAdministracao({Conta,Sessao,segredo:secret,registrarAuditoria:d=>logs.push(d)}),sessionDeleted,logs};
}
test('admin localiza cadastros anteriores e devolve somente campos permitidos',async()=>{
 const {s}=fixture();const all=await s.listar();assert.equal(all.total,2);
 assert.ok(!JSON.stringify(all).includes('cpf_hash'));assert.ok(!JSON.stringify(all).includes('NAO_EXIBIR'));
 assert.equal(all.contas[0].cpfFinal,null);assert.equal(all.contas[1].cpfFinal,'09');
 assert.equal((await s.listar({cpf})).contas[0].id,ID);
 assert.equal((await s.listar({telefone:phone})).contas[0].id,ID);
 await assert.rejects(s.listar({cpf:'00000000001'}),{status:400});
 await assert.rejects(s.listar({pagina:-1}),{status:400});
});
test('exclusão exige confirmação e operador, só conta declarada, revoga sessões',async()=>{
 const {s,sessionDeleted,logs}=fixture();
 await assert.rejects(s.excluir({id:ID,confirmar:false},'admin'),{status:400});
 await assert.rejects(s.excluir({id:ID,confirmar:true},''),{status:403});
 await assert.rejects(s.excluir({id:OTHER,confirmar:true},'admin'),{status:404});
 assert.deepEqual(await s.excluir({id:ID,confirmar:true},'admin'),{ok:true,sessoesRemovidas:true});
 assert.deepEqual(sessionDeleted,[{conta_id:ID}]);assert.equal(logs[0].acao,'excluir-conta-declarada');
 assert.equal((await s.listar()).total,1);assert.equal((await s.listar()).contas[0].id,OTHER);
 await assert.rejects(s.excluir({id:ID,confirmar:true},'admin'),{status:404});
});
