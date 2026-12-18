const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const turno=()=>new Promise(r=>setImmediate(r));
function fixture(fetch,immediateTimeout=false){
 const elements={},listeners={},timers=new Map();let ti=0;
 const make=()=>({textContent:'',value:'',disabled:false,hidden:false,readOnly:false,dataset:{},children:[],addEventListener(k,fn){this[k]=fn;},removeAttribute(k){delete this[k];},select(){},matches:()=>false,replaceChildren(){this.children=[];this.value='';},appendChild(c){this.children.push(c);if(!this.value)this.value=c.value;}});
 for(const [,id]of fs.readFileSync(path.join(__dirname,'../public/cambista/painel.html'),'utf8').matchAll(/id="([^"]+)"/g))elements[id]=make();
 const boxes=[make(),make()];boxes[0].dataset={repasseId:'111111111111111111111111',centavos:'10000'};boxes[1].dataset={repasseId:'222222222222222222222222',centavos:'5000'};
 const document={createElement:make,getElementById:id=>elements[id],querySelectorAll:()=>boxes,addEventListener(type,fn){if(type==='DOMContentLoaded')fn();else(listeners[type]||=[]).push(fn);},dispatchEvent(e){for(const fn of listeners[e.type]||[])fn(e);}};
 const scope={AbortController,setTimeout:immediateTimeout?fn=>setImmediate(fn):setTimeout,clearTimeout:immediateTimeout?clearImmediate:clearTimeout,document,window:{addEventListener(){}},CustomEvent:class {constructor(type){this.type=type;}},setInterval(fn){timers.set(++ti,fn);return ti;},clearInterval:id=>timers.delete(id),fetch,confirm:()=>true,navigator:{clipboard:{writeText:async()=>{}}},console};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/cambista/repasse-pix.js'),'utf8'),scope);
 return{elements,boxes,timers,document};
}
const semanas=()=>({ok:true,json:async()=>({success:true,semanas:[{semana:'2026-12-14',repasseBruto:150,comissao:45.3,aRepassar:104.7,aReceber:0,quantidade:3}]})});
const resposta=cobranca=>({ok:true,status:200,json:async()=>({success:true,cobranca})});
const pending={semana:'2026-12-14',id:'aaaaaaaaaaaaaaaaaaaaaaaa',estado:'aberto',valor:104.70,quantidade:3,comissaoIds:['111111111111111111111111','222222222222222222222222'],email:'c@example.com',qr:'pix-code',qrImagem:'aW1hZ2U=',pagamentoId:'ORD12345678901234567890123456',referencia:'repasse_aaaaaaaaaaaaaaaaaaaaaaaa',expiraEm:new Date(Date.now()+1800000).toISOString()};
test('seleciona semana, gera QR pelo valor líquido e só exibe comprovante após confirmação',async()=>{
 const requests=[];let current=null;
 const f=fixture(async(url,options)=>{requests.push({url,options});if(url.endsWith('/semanas'))return semanas();if(options?.method==='POST'){current={...pending};return resposta(current);}return resposta(current);});await turno();
 f.elements['repasse-email'].value='c@example.com';f.elements['repasse-semana'].value='2026-12-14';f.elements['repasse-semana'].change();assert.match(f.elements['repasse-selecionado'].textContent,/104,70/);
 await f.elements['form-repasse-pix'].submit({preventDefault(){}});assert.equal(f.elements['repasse-pix-imagem'].hidden,false);assert.equal(f.elements['repasse-pix-codigo'].value,'pix-code');assert.equal(f.elements['repasse-pix-comprovante'].textContent,'');assert.equal(f.timers.size,1);assert.equal(f.elements['repasse-semana'].disabled,true);
 const body=JSON.parse(requests.find(r=>r.options?.method==='POST').options.body);assert.equal(body.semana,'2026-12-14');assert.equal(body.comissaoIds,undefined);assert.equal(body.valor,undefined);
 current={...pending,estado:'pago',pagoEm:new Date().toISOString()};f.elements['repasse-pix-atualizar'].click();await turno();assert.equal(f.elements['repasse-pix-imagem'].hidden,true);assert.match(f.elements['repasse-pix-comprovante'].textContent,/Pagamento confirmado/);assert.equal(f.timers.size,0);
});
test('falha após emitir recupera cobrança aberta antes de permitir outra seleção',async()=>{
 let current=null,posts=0;const f=fixture(async(url,options)=>{if(url.endsWith('/semanas'))return semanas();if(options?.method==='POST'){posts++;current={...pending,qr:'',qrImagem:''};throw Error('resposta perdida');}return resposta(current);});await turno();f.elements['repasse-email'].value='c@example.com';f.elements['repasse-semana'].value='2026-12-14';f.elements['repasse-semana'].change();await f.elements['form-repasse-pix'].submit({preventDefault(){}});assert.equal(posts,1);assert.equal(f.elements['repasse-semana'].disabled,true);assert.equal(f.elements['btn-pagar-repasse'].textContent,'Recuperar Pix aberto');assert.equal(f.elements['repasse-email'].readOnly,true);assert.equal(f.elements['repasse-pix-cancelar'].hidden,false);
});
test('Pix existente mantém botão clicável e reabre QR sem emitir outra cobrança',async()=>{
 let posts=0;
 const f=fixture(async(url,options)=>{if(url.endsWith('/semanas'))return semanas();if(options?.method==='POST')posts++;return resposta({...pending});});await turno();
 assert.equal(f.elements['btn-pagar-repasse'].disabled,false);assert.equal(f.elements['btn-pagar-repasse'].textContent,'Ver Pix gerado');
 await f.elements['form-repasse-pix'].submit({preventDefault(){}});assert.equal(posts,0);assert.equal(f.elements['repasse-pix-cobranca'].hidden,false);assert.equal(f.elements['repasse-pix-codigo'].value,'pix-code');
});
test('timeout na emissão libera controles e informa resultado incerto sem uma segunda emissão',async()=>{
 let posts=0;
 const f=fixture(async(url,options)=>{
  if(url.endsWith('/semanas'))return semanas();
  if(options?.method==='POST'){posts++;return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('timeout'))));}
  return resposta(null);
 },true);await turno();f.elements['repasse-semana'].value='2026-12-14';
 await f.elements['form-repasse-pix'].submit({preventDefault(){}});
 assert.equal(posts,1);assert.equal(f.elements['btn-pagar-repasse'].disabled,false);assert.match(f.elements['repasse-pix-status'].textContent,/demorou além do prazo/);
});
test('consulta automática pendente não trava o botão de acesso ao Pix existente',async()=>{
 let reads=0,release;
 const f=fixture(async(url)=>{if(url.endsWith('/semanas'))return semanas();if(++reads===1)return resposta({...pending});return new Promise(r=>release=r);});await turno();
 const poll=[...f.timers.values()][0];poll();assert.equal(f.elements['btn-pagar-repasse'].disabled,false);
 await f.elements['form-repasse-pix'].submit({preventDefault(){}});assert.equal(f.elements['repasse-pix-cobranca'].hidden,false);
 release(resposta({...pending}));await turno();
});
