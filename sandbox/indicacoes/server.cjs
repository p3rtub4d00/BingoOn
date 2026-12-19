'use strict';
// Standalone, in-memory demonstration. Never import this into the live application.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const token = () => randomBytes(18).toString('hex');
const integer = n => Number.isSafeInteger(n) && n >= 1 && n <= 1000;
const fail = (status, message) => Object.assign(new Error(message), { status });
function createDemo({masterPage, adminKey = token()} = {}) {
  const accounts = new Map(), links = new Map(), orders = new Map(), history = [];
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
  const server = http.createServer(async (req,res) => {
    const send = (status, data, type='application/json; charset=utf-8') => {
      res.writeHead(status, {'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"});
      res.end(type.startsWith('application/json')?JSON.stringify(data):data);
    };
    try {
      const url = new URL(req.url,'http://localhost'), route = url.pathname, method=req.method;
      if (method==='GET' && route==='/') return send(200,fs.readFileSync(path.join(__dirname,'shared.html')), 'text/html; charset=utf-8');
      if (method==='GET' && route==='/master' && masterPage) return send(200,fs.readFileSync(masterPage),'text/html; charset=utf-8');
      let data={};
      if (method==='POST') {
        if (!String(req.headers['content-type']).startsWith('application/json')) throw fail(415,'Use JSON.');
        let raw='';
        for await (const chunk of req) {raw+=chunk; if(raw.length>8192) throw fail(413,'Dados demais.');}
        try {data=JSON.parse(raw);} catch {throw fail(400,'JSON inválido.');}
        if(!data || typeof data!=='object' || Array.isArray(data)) throw fail(400,'Dados inválidos.');
      }
      const key = String(req.headers.authorization||'').replace(/^Bearer /,'');
      if (route==='/api/master') {
        const a=Buffer.from(key), b=Buffer.from(adminKey);
        if(a.length!==b.length || !timingSafeEqual(a,b)) throw fail(401,'Chave de demonstração inválida.');
        if (method==='POST') {
          if(typeof data.enabled!=='boolean'||!integer(data.cap)) throw fail(400,'Limite: 1 a 1000.');
          settings={enabled:data.enabled,cap:data.cap};
        } else if(method!=='GET') throw fail(405,'Método inválido.');
        return send(200,{settings,accounts:accounts.size,bonuses:history.reduce((n,h)=>n+h.reward,0),history});
      }
      if (method==='POST' && route==='/api/accounts') {
        if(accounts.size>=1000) throw fail(429,'Limite do ambiente de demonstração.');
        if(accounts.has(key)) return send(200,{token:key,...state(session(key))});
        const id=token(), code=token().slice(0,16), ref=links.get(data.referral);
        const account={code,referrer:ref||null,balance:0,firstRegular:false};
        accounts.set(id,account); links.set(code,account);
        return send(201,{token:id,...state(account)});
      }
      if (method==='GET' && route==='/api/me') return send(200,state(session(key)));
      if (method==='POST' && route==='/api/orders') {
        const a=session(key);
        if(!['regular','special'].includes(data.kind)||!integer(data.quantity)||typeof data.id!=='string'||!/^[a-zA-Z0-9-]{8,80}$/.test(data.id)) throw fail(400,'Compra fictícia inválida.');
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
  });
  return {server,adminKey};
}
if (require.main===module) {
  const {server,adminKey}=createDemo({masterPage:process.argv[2],adminKey:process.env.DEMO_ADMIN_KEY||undefined});
  const port=Number(process.env.DEMO_PORT||8787);
  server.listen(port,'127.0.0.1',()=>console.log('Demonstração isolada: http://127.0.0.1:'+port+' | Master: /master | Chave: '+adminKey));
}
module.exports={createDemo};
