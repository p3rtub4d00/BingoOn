const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const turno=()=>new Promise(r=>setImmediate(r));
function fixture(fetch){
 const elements={},listeners={},timers=new Map();let ti=0;
 const make=()=>({textContent:'',value:'',disabled:false,hidden:false,readOnly:false,dataset:{},children:[],addEventListener(k,fn){this[k]=fn;},removeAttribute(k){delete this[k];},select(){},matches:()=>false});
 for(const [,id]of fs.readFileSync(path.join(__dirname,'../public/cambista/painel.html'),'utf8').matchAll(/id="([^"]+)"/g))elements[id]=make();
 const boxes=[make(),make()];boxes[0].dataset={repasseId:'111111111111111111111111',centavos:'10000'};boxes[1].dataset={repasseId:'222222222222222222222222',centavos:'5000'};
 const document={getElementById:id=>elements[id],querySelectorAll:()=>boxes,addEventListener(type,fn){if(type==='DOMContentLoaded')fn();else(listeners[type]||=[]).push(fn);},dispatchEvent(e){for(const fn of listeners[e.type]||[])fn(e);}};
 const scope={document,window:{addEventListener(){}},CustomEvent:class {constructor(type){this.type=type;}},setInterval(fn){timers.set(++ti,fn);return ti;},clearInterval:id=>timers.delete(id),fetch,confirm:()=>true,navigator:{clipboard:{writeText:async()=>{}}},console};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/cambista/repasse-pix.js'),'utf8'),scope);
 return{elements,boxes,timers,document};
}
const resposta=cobranca=>({ok:true,status:200,json:async()=>({success:true,cobranca})});
const pending={id:'aaaaaaaaaaaaaaaaaaaaaaaa',estado:'aberto',valor:150,quantidade:2,comissaoIds:['111111111111111111111111','222222222222222222222222'],email:'c@example.com',qr:'pix-code',qrImagem:'aW1hZ2U=',pagamentoId:'ORD12345678901234567890123456',referencia:'repasse_aaaaaaaaaaaaaaaaaaaaaaaa',expiraEm:new Date(Date.now()+1800000).toISOString()};
test('seleciona vendas, gera QR pelo valor integral e só exibe comprovante após confirmação',async()=>{
 const requests=[];let current=null;
 const f=fixture(async(url,options)=>{requests.push({url,options});if(options?.method==='POST'){current={...pending};return resposta(current);}return resposta(current);});await turno();
 f.elements['repasse-email'].value='c@example.com';f.elements['repasse-selecionar'].click();assert.match(f.elements['repasse-selecionado'].textContent,/150,00/);
 await f.elements['form-repasse-pix'].submit({preventDefault(){}});assert.equal(f.elements['repasse-pix-imagem'].hidden,false);assert.equal(f.elements['repasse-pix-codigo'].value,'pix-code');assert.equal(f.elements['repasse-pix-comprovante'].textContent,'');assert.equal(f.timers.size,1);assert.ok(f.boxes.every(c=>c.disabled));
 const body=JSON.parse(requests.find(r=>r.options?.method==='POST').options.body);assert.deepEqual(body.comissaoIds,pending.comissaoIds);assert.equal(body.valor,undefined);
 current={...pending,estado:'pago',pagoEm:new Date().toISOString()};f.elements['repasse-pix-atualizar'].click();await turno();assert.equal(f.elements['repasse-pix-imagem'].hidden,true);assert.match(f.elements['repasse-pix-comprovante'].textContent,/Pagamento confirmado/);assert.equal(f.timers.size,0);
});
test('falha após emitir recupera cobrança aberta antes de permitir outra seleção',async()=>{
 let current=null,posts=0;const f=fixture(async(url,options)=>{if(options?.method==='POST'){posts++;current={...pending,qr:'',qrImagem:''};throw Error('resposta perdida');}return resposta(current);});await turno();f.elements['repasse-email'].value='c@example.com';f.elements['repasse-selecionar'].click();await f.elements['form-repasse-pix'].submit({preventDefault(){}});assert.equal(posts,1);assert.ok(f.boxes.every(c=>c.disabled));assert.equal(f.elements['btn-pagar-repasse'].textContent,'Recuperar Pix aberto');assert.equal(f.elements['repasse-email'].readOnly,true);assert.equal(f.elements['repasse-pix-cancelar'].hidden,false);
});
