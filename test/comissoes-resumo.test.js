const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const turno=()=>new Promise(r=>setImmediate(r));
test('pagamento conjunto preserva chave e seleção depois de resposta perdida',async()=>{
 const storage=new Map(),requests=[],tabela={children:[],replaceChildren(){this.children=[];},appendChild(n){this.children.push(n);}},status={textContent:''};
 const element=()=>({children:[],appendChild(n){this.children.push(n);},addEventListener(k,fn){this[k]=fn;}});
 const ids=['111111111111111111111111','222222222222222222222222'];let lost=true,paid=false;
 const scope={document:{getElementById:id=>id==='comissoes-resumo-corpo'?tabela:status,createElement:element,addEventListener(name,fn){if(name==='DOMContentLoaded')fn();},dispatchEvent(){}},CustomEvent:class {constructor(type){this.type=type;}},crypto:{randomUUID},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},confirm:()=>true,
 fetch:async(url,options)=>{
  if(options){requests.push(options);paid=true;if(lost){lost=false;throw Error('resposta perdida');}return{ok:true,json:async()=>({success:true,jaPago:true,valor:45.3,quantidade:2,id:'lote'})};}
  return{ok:true,json:async()=>({success:true,cambistas:paid?[]:[{id:'aaaaaaaaaaaaaaaaaaaaaaaa',usuario:'João',manual:45,online:0.3,total:45.3,valorCentavos:4530,comissaoIds:ids,repassePendente:150}]})};
 }};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/admin/comissoes-resumo.js'),'utf8'),scope);await turno();
 const button=tabela.children[0].children[5].children[0];await button.click();assert.equal(storage.size,1);assert.equal(button.disabled,false);await button.click();assert.equal(storage.size,0);assert.equal(requests[0].headers['Idempotency-Key'],requests[1].headers['Idempotency-Key']);assert.equal(requests[0].body,requests[1].body);assert.match(status.textContent,/já estava confirmado/);
});
