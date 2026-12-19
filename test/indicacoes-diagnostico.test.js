'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {diagnosticarIndicacoes}=require('../lib/indicacoes/diagnostico');
const {registrarAdministracao}=require('../lib/indicacoes/administracao');
test('diagnóstico fixo e repetível sem efeitos financeiros',async()=>{
 const a=await diagnosticarIndicacoes(),b=await diagnosticarIndicacoes();
 assert.deepEqual(a,b);assert.equal(a.modo,'ficticio');assert.equal(a.total,9);assert.equal(a.aprovados,9);assert.equal(a.bonificacoesReaisLiberadas,false);
});
test('rota de diagnóstico passa por autenticação administrativa e verificação de origem',async()=>{
 const rotas=new Map(),app={get:(p,...f)=>rotas.set(p,f),post:(p,...f)=>rotas.set(p,f)};
 const checkAdmin=()=>{};
 const mongoose={models:{ContaIndicacaoDeclarada:{},SessaoIndicacaoDeclarada:{}}};
 registrarAdministracao({app,mongoose,checkAdmin,segredo:'nao-e-usado-pelo-diagnostico-1234567890',baseURL:'https://example.test',pagina:'ficticia'});
 const [auth,origem,action]=rotas.get('/admin/api/indicacoes/diagnostico');
 assert.equal(auth,checkAdmin);
 let status,body,prox=false;const res={set(){},status(x){status=x;return this},json(x){body=x;return this}};
 origem({is:()=>true,get:()=> 'https://outra.test'},res,()=>{prox=true});assert.equal(status,403);assert.equal(prox,false);
 origem({is:()=>true,get:()=> 'https://example.test'},res,()=>{prox=true});assert.equal(prox,true);
 await action({},res);assert.equal(body.aprovados,9);assert.equal(body.bonificacoesReaisLiberadas,false);
});
test('interface administrativa inclui diagnóstico isolado com feedback e JavaScript válido',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const html=fs.readFileSync(path.join(__dirname,'../lib/indicacoes/administracao.html'),'utf8');
 assert.match(html,/id="diagnosticar"/);assert.match(html,/Não gera Pix/);
 assert.match(html,/\/admin\/api\/indicacoes\/diagnostico/);
 assert.match(html,/textContent=c.nome/);
 new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
});
