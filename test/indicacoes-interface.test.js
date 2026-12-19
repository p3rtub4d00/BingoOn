'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../lib/indicacoes/pagina.html'),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(script);
test('painel oculta introdução ao entrar e restaura ao sair',()=>{
 const els={};const $=id=>els[id]??=( {setAttribute(k,v){this[k]=v},classList:{toggle(k,v){this[k]=v}}} );
 const snippet=script.slice(script.indexOf('function mostrarConta('),script.indexOf('async function request('));
 const context=vm.createContext({$});vm.runInContext(snippet,context);
 context.mostrarConta(true);
 for(const id of ['intro-hero','intro-rules','auth-intro','formularios'])assert.equal($(id).hidden,true);
 assert.equal($('painel').hidden,false);assert.equal($('layout').classList['logged-in'],true);assert.equal($('account-card')['aria-labelledby'],'panel-title');
 context.mostrarConta(false);
 for(const id of ['intro-hero','intro-rules','auth-intro','formularios'])assert.equal($(id).hidden,false);
 assert.equal($('painel').hidden,true);assert.equal($('layout').classList['logged-in'],false);assert.equal($('meu-link').value,'');
});
for(const fail of ['none','login','signup'])test('cadastro e login automático: '+fail,async()=>{
 const snippet=script.slice(script.indexOf("$('cadastro').addEventListener('submit'"),script.indexOf("$('acesso').addEventListener('submit'"));
 let calls=[],messages=[],panel=false,tab,cb,task;
 const els={cpf:{value:'123'},phone:{value:'456'},senha:{value:'k4m8p2'},declaracao:{checked:true},maior18:{checked:true},cadastro:{reset(){els.senha.value=''},addEventListener(_,f){cb=f}},acesso:{reset(){}},'cpf-login':{},'phone-login':{},'senha-login':{focus(){}}};
 const $=id=>els[id];const context={$: $,live:true,run:fn=>{task=fn();return task},request:async(path,body)=>{calls.push(path);if(path==='api/cadastrar'&&fail==='signup')throw Error('failed');if(path==='api/login'){assert.equal(body.senha,'k4m8p2');if(fail==='login')throw Error('failed');}return {}},feedback:m=>messages.push(m),setTab:v=>tab=v,exibirPainel:()=>{panel=true}};
 vm.runInNewContext(snippet,context);cb({preventDefault(){}});
 if(fail==='signup'){await assert.rejects(task);assert.equal(panel,false);assert.deepEqual(calls,['api/cadastrar']);return;}
 await task;assert.ok(messages[0].includes('Conta criada com sucesso'));assert.equal(els.senha.value,'');
 if(fail==='login'){assert.equal(panel,false);assert.equal(tab,false);assert.equal(els['senha-login'].value,'');assert.deepEqual(calls,['api/cadastrar','api/login']);}else{assert.equal(panel,true);assert.deepEqual(calls,['api/cadastrar','api/login','api/me']);}
});
