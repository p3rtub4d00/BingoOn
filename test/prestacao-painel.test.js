const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {randomUUID}=require('node:crypto');
function painel(storage,fetch){
 const els={};const html=fs.readFileSync(path.join(__dirname,'../public/cambista/painel.html'),'utf8');
 function element(){return {value:'',textContent:'',innerHTML:'',disabled:false,style:{},children:[],classList:{add(){}},addEventListener(name,fn){this[name]=fn;},appendChild(e){this.children.push(e);},setAttribute(){},scrollIntoView(){},focus(){},reset(){}};}
 for(const [,id] of html.matchAll(/id="([^"]+)"/g))els[id]=element();
 const scope={document:{getElementById:id=>els[id],createElement:element,dispatchEvent(){},addEventListener(name,fn){fn();}},CustomEvent:class {constructor(type){this.type=type;}},window:{location:{origin:'https://bingo.example'},print(){}},crypto:{randomUUID},URL,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},fetch,setTimeout(){},confirm:()=>true,console};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/cambista/painel.js'),'utf8'),scope);return els;
}
const turno=()=>new Promise(r=>setImmediate(r));
test('painel recupera venda após resposta perdida e recarga, sem gerar outra comissão',async()=>{
 const storage=new Map(),calls=[];let lost=true,sales=0;
 const fetch=async(url,options)=>{
  const ok=d=>({ok:true,json:async()=>d});
  if(url==='/cambista/meu-status')return ok({success:true,usuario:'joao',repassePendente:sales*7,percentualComissao:30,limiteRepasse:100,precoCartela:5,oferta:{linha:50,cheia:100,preco:5}});
  if(url==='/cambista/minhas-comissoes')return ok({success:true,comissoes:[],totalPendente:0,totalVendido:sales*10,totalComissao:sales*3,repassePendente:sales*7});
  assert.equal(url,'/cambista/gerar-cartelas');calls.push(options);if(lost){lost=false;sales++;throw Error('resposta perdida');}
  return ok({success:true,vendaId:'123',comissao:3,repasse:7,jaRegistrada:true,cartelas:[{c_id:'original',s_id:522,data:[]}]});
 };
 let el=painel(storage,fetch);await turno();el['manual-nome'].value='Maria';el['manual-telefone'].value='69';el['quantidade-manual'].value='2';
 await el['form-gerar-cartelas-cambista'].submit({preventDefault(){}});assert.equal(storage.size,1);assert.equal(calls.length,1);
 el=painel(storage,fetch);await turno();assert.equal(el['manual-nome'].value,'Maria');assert.equal(el['quantidade-manual'].value,2);
 await el['form-gerar-cartelas-cambista'].submit({preventDefault(){}});
 assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key']);assert.equal(calls[0].body,calls[1].body);assert.equal(storage.size,0);assert.equal(sales,1);assert.equal(el['cartelas-preview-container'].children.length,1);assert.match(el['cambista-saldo'].textContent,/7,00/);assert.match(el['total-comissao'].textContent,/3,00/);assert.match(el['venda-status'].textContent,/recuperada/);
});
test('painel mantém tentativa incerta e não aceita segundo envio durante a primeira requisição',async()=>{
 const storage=new Map();let release,requests=0;const wait=new Promise(r=>release=r);
 const fetch=async(url)=>{
   if(url==='/cambista/gerar-cartelas'){requests++;await wait;throw Error('falha');}
   return {ok:true,json:async()=>url.includes('meu-status')?{success:true,usuario:'joao',percentualComissao:0,oferta:{linha:1,cheia:2,preco:5}}:{success:true,comissoes:[]}};
 };
 const el=painel(storage,fetch);await turno();el['manual-nome'].value='Maria';el['quantidade-manual'].value='1';
 const first=el['form-gerar-cartelas-cambista'].submit({preventDefault(){}});await turno();await el['form-gerar-cartelas-cambista'].submit({preventDefault(){}});assert.equal(requests,1);release();await first;assert.equal(storage.size,1);assert.equal(el['btn-gerar-manual'].disabled,false);
});
