'use strict';
// In-memory test data only. No access to payments, production DB or draws.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, timingSafeEqual, createHash, createHmac } = require('node:crypto');
const {gerarCartela}=require('../../demo-site/model');
const token = () => randomBytes(18).toString('hex');
const integer = n => Number.isSafeInteger(n) && n >= 1 && n <= 1000;
const fail = (status, message) => Object.assign(new Error(message), { status });
function createDemo({masterPage, adminKey = token(), accessKey, adminCheck = () => false, portalPath = "/indicacoes-teste/"} = {}) {
  const accounts = new Map(), links = new Map(), orders = new Map(), history = [], identities = new Map();
  const digits = v => typeof v==='string'&&/^[0-9.() -]{1,24}$/.test(v)?v.replace(/\D/g,''):'';
  const testCpf = v => /^000000000(0[1-9]|[1-9][0-9])$/.test(v);
  const testPhone = v => /^00[0-9]{9}$/.test(v);
  // The private demonstration may accept a participant's own valid-format data.
  // Never retain raw identifiers: an ephemeral secret protects low-entropy values.
  const identitySecret=randomBytes(32);
  const identityKey=(kind,value)=>createHmac('sha256',identitySecret).update(kind+':'+value).digest('hex');
  const validCpf=v=>{
    if(!/^\d{11}$/.test(v)||/^(\d)\1{10}$/.test(v))return false;
    for(const n of [9,10]){
      const sum=[...v.slice(0,n)].reduce((total,d,i)=>total+Number(d)*(n+1-i),0);
      if((sum*10%11)%10!==Number(v[n]))return false;
    }
    return true;
  };
  const validPhone=v=>/^[1-9][1-9]9\d{8}$/.test(v);
  let settings = { enabled: true, cap: 100 };
  function session(key) {
    const account = accounts.get(key);
    if (!account) throw fail(401, 'Abra uma conta fictícia primeiro.');
    return account;
  }
  function state(a) {
    return { code:a.code, indicatedBy:!!a.referrer, balance:a.balance, firstRegular:a.firstRegular,
      orders:[...orders.values()].filter(o=>o.buyer===a.code).map(({ id,kind,quantity,status,reward })=>({id,kind,quantity,status,reward})) };
  }
  const handler = async (req,res) => {
    const send = (status, data, type='application/json; charset=utf-8') => {
      res.writeHead(status, {'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"});
      res.end(type.startsWith('application/json')?JSON.stringify(data):data);
    };
    try {
      const url = new URL(req.url,'http://localhost'), route = url.pathname, method=req.method;
      if (method==='GET' && route==='/') return send(200,fs.readFileSync(path.join(__dirname,'shared.html')), 'text/html; charset=utf-8');
      if (method==='GET' && route==='/master' && masterPage) {
        if(accessKey && !adminCheck(req)) {res.writeHead(302,{'Location':'/admin/login.html','Cache-Control':'no-store'});return res.end();}
        return send(200,fs.readFileSync(masterPage),'text/html; charset=utf-8');
      }
      if(accessKey && route!=='/api/master' && req.headers['x-demo-access']!==accessKey) throw fail(403,'Acesse pelo link privado de teste.');
      let data={};
      if (method==='POST') {
        if (!String(req.headers['content-type']).startsWith('application/json')) throw fail(415,'Use JSON.');
        if(req.body!==undefined){data=req.body;if(JSON.stringify(data).length>8192)throw fail(413,'Dados demais.');}
        else {let raw='';for await (const chunk of req) {raw+=chunk; if(raw.length>8192) throw fail(413,'Dados demais.');}
        try {data=JSON.parse(raw);} catch {throw fail(400,'JSON inválido.');}}
        if(!data || typeof data!=='object' || Array.isArray(data)) throw fail(400,'Dados inválidos.');
      }
      const key = String(req.headers.authorization||'').replace(/^Bearer /,'');
      if (route==='/api/master') {
        const a=Buffer.from(key), b=Buffer.from(adminKey);
        if(accessKey ? !adminCheck(req) : (a.length!==b.length || !timingSafeEqual(a,b))) throw fail(401,'Acesso administrativo necessário.');
        if(accessKey && method==='POST' && req.headers['x-demo-operation']!=='1') throw fail(403,'Operação não autorizada.');
        if (method==='POST') {
          if(typeof data.enabled!=='boolean'||!integer(data.cap)) throw fail(400,'Limite: 1 a 1000.');
          settings={enabled:data.enabled,cap:data.cap};
        } else if(method!=='GET') throw fail(405,'Método inválido.');
        return send(200,{settings,accounts:accounts.size,bonuses:history.reduce((n,h)=>n+h.reward,0),history,...(accessKey?{testPath:portalPath+"#access="+accessKey}:{})});
      }
      if (method==='POST' && route==='/api/accounts') {
        if(accounts.size>=1000) throw fail(429,'Limite do ambiente de demonstração.');
        if(accounts.has(key)) return send(200,{token:key,...state(session(key))});
        const id=token(), code=token().slice(0,16), ref=links.get(data.referral);
        const cpf=digits(data.cpf), phone=digits(data.phone);
        const identified=!!(accessKey||data.cpf||data.phone);
        if(identified&&!(testCpf(cpf)&&testPhone(phone))){
          if(!accessKey)throw fail(400,'Use apenas CPF e telefone fictícios.');
          if(!validCpf(cpf))throw fail(400,'Informe um CPF válido (11 dígitos).');
          if(!validPhone(phone))throw fail(400,'Informe um celular com DDD e 9 dígitos.');
        }
        if(identified&&(identities.has(identityKey('cpf',cpf))||identities.has(identityKey('phone',phone))))throw fail(409,'Cadastro de simulação já existe. Use o código de acesso.');
        const recovery=identified?randomBytes(12).toString('hex'):null;
        const account={code,referrer:ref||null,balance:0,firstRegular:false,id,recovery};
        if(identified){identities.set(identityKey('cpf',cpf),account);identities.set(identityKey('phone',phone),account);}
        accounts.set(id,account); links.set(code,account);
        return send(201,{token:id,...state(account),...(recovery?{recovery}:{} )});
      }
      if(method==='POST' && route==='/api/login'){
        const kind=data.kind, value=digits(data.value);
        const a=['cpf','phone'].includes(kind)?identities.get(identityKey(kind,value)):null;
        const supplied=Buffer.from(typeof data.recovery==='string'?data.recovery:'');
        const expected=Buffer.from(a?.recovery||'');
        if(!a||!expected.length||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))throw fail(401,'Identificação ou código de simulação inválido.');
        return send(200,{token:a.id,...state(a)});
      }
      if(method==='GET' && route==='/api/room'){
        const a=session(key);
        const page=Number(url.searchParams.get('page')||1);
        if(!Number.isSafeInteger(page)||page<1||page>Math.max(1,Math.ceil(a.balance/10)))throw fail(400,'Página inválida.');
        const cards=Array.from({length:Math.min(10,Math.max(0,a.balance-(page-1)*10))},(_,i)=>{
          const number=(page-1)*10+i+1;
          let counter=0;
          const rand=()=>createHash('sha256').update(a.code+':'+number+':'+counter++).digest().readUInt32BE(0)/4294967296;
          return {number,grid:gerarCartela(rand)};
        });
        return send(200,{total:a.balance,page,cards,kind:'regular',simulation:true});
      }
      if (method==='GET' && route==='/api/me') return send(200,state(session(key)));
      if (method==='POST' && route==='/api/orders') {
        const a=session(key);
        if(!['regular','special'].includes(data.kind)||!integer(data.quantity)||(data.kind==='regular'&&data.quantity<5)||typeof data.id!=='string'||!/^[a-zA-Z0-9-]{8,80}$/.test(data.id)) throw fail(400,'Compra fictícia inválida.');
        const existing=orders.get(data.id);
        if(existing) {
          if(existing.buyer!==a.code||existing.kind!==data.kind||existing.quantity!==data.quantity) throw fail(409,'Identificador em uso.');
          return send(200,state(a));
        }
        if(orders.size>=10000) throw fail(429,'Limite de simulações.');
        orders.set(data.id,{id:data.id,buyer:a.code,kind:data.kind,quantity:data.quantity,status:'pending',reward:0});
        return send(201,state(a));
      }
      if (method==='POST' && route==='/api/settle') {
        const a=session(key), o=orders.get(data.id);
        if(!o||o.buyer!==a.code) throw fail(404,'Compra fictícia não encontrada.');
        if(!['confirmed','cancelled'].includes(data.status)) throw fail(400,'Estado inválido.');
        if(o.status!=='pending') return send(200,state(a));
        o.status=data.status;
        if(o.status==='confirmed'&&o.kind==='regular'&&!a.firstRegular){
          a.firstRegular=true;
          if(settings.enabled&&a.referrer&&a.referrer!==a){
            o.reward=Math.min(o.quantity,settings.cap);
            a.referrer.balance+=o.reward;
            history.push({order:o.id,referrer:a.referrer.code,buyer:a.code,reward:o.reward});
          }
        }
        return send(200,state(a));
      }
      return send(404,{error:'Página não encontrada.'});
    } catch(e) {return send(e.status||500,{error:e.status?e.message:'Erro no ambiente fictício.'});}
  };
  const server=http.createServer(handler);
  return {server,handler,adminKey};
}
if (require.main===module) {
  const {server,adminKey}=createDemo({masterPage:process.argv[2],adminKey:process.env.DEMO_ADMIN_KEY||undefined});
  const port=Number(process.env.DEMO_PORT||8787);
  server.listen(port,'127.0.0.1',()=>console.log('Demonstração isolada: http://127.0.0.1:'+port+' | Master: /master | Chave: '+adminKey));
}
module.exports={createDemo};
