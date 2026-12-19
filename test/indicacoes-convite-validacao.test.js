'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {criarRecebimento,lerCookieConvite,COOKIE,DURACAO,OPCOES_COOKIE}=require('../lib/indicacoes/convite-validacao');
const secret='segredo-local-de-teste-nao-usado-em-producao-12345';
const codigo='abcdefghijklmnopqrstuvwx',outro='ABCDEFGHIJKLMNOPQRSTUVWX';
test('vínculo temporário de convidado dispensa cadastro e não contém CPF ou pagamento',()=>{
 let now=Date.now();const r=criarRecebimento({segredo:secret,agora:()=>now});
 const token=r.emitir(codigo);assert.equal(r.ler(token),codigo);
 assert.equal(r.ler(token.replace(codigo,outro)),null);
 assert.equal(r.ler(token.slice(0,-1)+(token.endsWith('A')?'B':'A')),null);
 assert.equal(criarRecebimento({segredo:secret+'outro',agora:()=>now}).ler(token),null);
 assert.equal(r.ler(null),null);assert.equal(r.ler(''),null);
 assert.throws(()=>r.emitir('invalid'),{status:404});
 now+=DURACAO;assert.equal(r.ler(token),null);
});
test('cookie separado, HTTPS e escopo restrito à área sem checkout',()=>{
 const token=criarRecebimento({segredo:secret}).emitir(codigo);
 assert.equal(lerCookieConvite({headers:{cookie:'x=1; '+COOKIE+'='+token}}),token);
 assert.equal(lerCookieConvite({headers:{cookie:COOKIE+'='+token+'; '+COOKIE+'=outro'}}),'');
 assert.equal(lerCookieConvite({headers:{}}),'');
 assert.deepEqual(OPCOES_COOKIE,{httpOnly:true,secure:true,sameSite:'strict',path:'/indicacoes'});
});
test('interface verifica a persistência antes de informar sucesso',async()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../lib/indicacoes/convite.html'),'utf8');
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const vm=require('node:vm');let callback;const btn={addEventListener(_,f){callback=f}},feedback={textContent:''},calls=[];
 const ctx={document:{getElementById:id=>id==='verificar'?btn:feedback},location:{pathname:'/indicacoes/convite/'+codigo},fetch:async(url,options)=>{calls.push([url,options.method]);return {ok:true,json:async()=>({reconhecido: calls.length>1})}}};
 vm.runInNewContext(script,ctx);await new Promise(r=>setImmediate(r));assert.equal(feedback.textContent,'');
 await callback();assert.match(feedback.textContent,/Indicação reconhecida/);assert.deepEqual(calls.map(x=>x[1]),['GET','POST','GET']);assert.equal(btn.disabled,false);
});
