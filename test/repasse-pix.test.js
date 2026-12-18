const {test}=require('node:test');
const assert=require('node:assert/strict');
const {criarGestorRepassePix}=require('../lib/repasse-pix');
const {receberRepasse}=require('../lib/prestacao-cambista');
const {memoria}=require('./helpers/prestacao-memory');
const owner='aaaaaaaaaaaaaaaaaaaaaaaa',other='bbbbbbbbbbbbbbbbbbbbbbbb';
const ids=['111111111111111111111111','222222222222222222222222'];
function fixture(){
 const initial={Cambista:{[owner]:{_id:owner,ativo:true,pendente_repasse_centavos:15000}},Comissao:{}};
 ids.forEach((id,n)=>initial.Comissao[id]={_id:id,cambista_id:owner,origem:'manual',status_repasse:'pendente',status_pagamento:'pendente',repasse_centavos:n?10000:5000,valor_venda:n?100:50,valor_comissao:n?30:15});
 const mem=memoria(initial),orders=new Map(),requests=[],keys=new Map();
 const settings={active:'55',lost:false,reject:false,readFail:false,cancelFail:false,payOnCancel:false,hiddenSearch:false,ambiguous:false};
 function pay(id){const p=orders.get(id);p.status='processed';p.status_detail='accredited';p.total_paid_amount=p.total_amount;p.transactions.payments[0].status='processed';p.transactions.payments[0].status_detail='accredited';}
 const response=(data,status=200)=>({ok:status<400,status,json:async()=>structuredClone(data)});
 const fetchImpl=async(url,o)=>{
  requests.push({url,method:o.method,key:o.headers['X-Idempotency-Key'],body:o.body,token:o.headers.Authorization});
  if(url.endsWith('/users/me'))return response({id:o.headers.Authorization.endsWith('99')?'99':'55',site_id:'MLB',tags:[]});
  if(o.method==='POST'&&url.endsWith('/v1/orders')){
   if(settings.reject)return response({error:'invalid_request'},400);
   if(keys.has(o.headers['X-Idempotency-Key']))return response({error:'idempotency_key_already_used'},409);
   const b=JSON.parse(o.body),id='ORD'+String(orders.size+1).padStart(26,'0');
   const p={id,type:'online',country_code:'BRA',user_id:o.headers.Authorization.endsWith('99')?'99':'55',external_reference:b.external_reference,status:'action_required',status_detail:'waiting_transfer',total_amount:b.total_amount,total_paid_amount:'0.00',transactions:{payments:[{amount:b.total_amount,status:'action_required',status_detail:'waiting_transfer',date_of_expiration:new Date(Date.now()+1800000).toISOString(),payment_method:{id:'pix',type:'bank_transfer',qr_code:'pix-'+id,qr_code_base64:'aW1hZ2U='}}]}};
   orders.set(id,p);keys.set(o.headers['X-Idempotency-Key'],id);if(settings.lost){settings.lost=false;throw Error('network lost after create');}return response(p);
  }
  if(url.includes('/v1/orders?')){const ref=new URL(url).searchParams.get('external_reference');let rows=[...orders.values()].filter(p=>p.external_reference===ref);if(settings.hiddenSearch)rows=[];if(settings.ambiguous&&rows.length)rows=[rows[0],{...rows[0],id:'ORD'+String(99).padStart(26,'0')}];return response({data:rows,paging:{total:String(rows.length)}});}
  const id=url.split('/').at(-1)==='cancel'?url.split('/').at(-2):url.split('/').at(-1);const p=orders.get(id);assert.ok(p,'unknown resource '+url);
  if(o.method==='POST'){
   if(settings.payOnCancel){pay(id);return response({error:'already_processed'},409);}
   if(settings.cancelFail)return response({error:'try_later'},500);
   p.status='canceled';p.status_detail='canceled_transaction';p.transactions.payments[0].status='canceled';return response(p);
  }
  if(settings.readFail)return response({error:'unavailable'},503);return response(p);
 };
 const ctx=id=>({contaId:id,userId:id,live:true,accessToken:'token-'+id});
 const gestorMP={paraNovaCobranca:async()=>ctx(settings.active),paraPagamento:async invoice=>ctx(invoice.mp_conta_id)};
 const gestor=criarGestorRepassePix({...mem,gestorMP,origin:'https://bingo.example',env:{MERCADOPAGO_API:'orders'},fetchImpl});
 return {mem,gestor,orders,requests,settings,pay,async gerar(selected=ids){return gestor.gerar(owner,selected,'cambista@example.com');}};
}
test('Pix soma valores integrais no servidor, reserva vendas e não quita a dívida ao gerar',async()=>{
 const f=fixture(),r=await f.gerar();assert.equal(r.valor,150);assert.equal(r.quantidade,2);assert.ok(r.qr);assert.equal(f.orders.size,1);assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);
 for(const c of Object.values(f.mem.db.Comissao)){assert.equal(c.status_repasse,'pendente');assert.equal(c.pix_repasse_id,r.id);assert.equal(c.status_pagamento,'pendente');}
 const body=JSON.parse(f.requests.find(x=>x.method==='POST').body);assert.equal(body.total_amount,'150.00');assert.equal(body.transactions.payments[0].expiration_time,'PT30M');
});
test('repetir emissão e recarregar status reutiliza o mesmo Pix',async()=>{
 const f=fixture();const a=await f.gerar(),b=await f.gerar(),c=await f.gestor.consultar(owner);assert.equal(a.id,b.id);assert.equal(a.pagamentoId,c.pagamentoId);assert.equal(f.orders.size,1);assert.equal(f.requests.filter(x=>x.method==='POST'&&x.url.endsWith('/orders')).length,1);
});
test('emissões concorrentes reservam uma única cobrança por cambista',async()=>{
 const f=fixture();const rs=await Promise.allSettled(Array.from({length:15},()=>f.gerar()));assert.ok(rs.some(r=>r.status==='fulfilled'));assert.equal(f.orders.size,1);assert.equal(Object.keys(f.mem.db.Invoice).length,1);
});
test('não aceita vendas alheias, online, recebidas, duplicadas ou valores inválidos',async()=>{
 for(const mode of ['alheia','online','recebida','valor']){const f=fixture();const c=f.mem.db.Comissao[ids[0]];if(mode==='alheia')c.cambista_id=other;if(mode==='online')c.origem='online';if(mode==='recebida')c.status_repasse='recebido';if(mode==='valor')c.repasse_centavos=-1;await assert.rejects(f.gerar());assert.equal(f.orders.size,0);assert.equal(Object.keys(f.mem.db.Invoice).length,0);}
 const f=fixture();await assert.rejects(f.gerar([ids[0],ids[0]]));await assert.rejects(f.gestor.gerar(owner,ids,'invalid'));assert.equal(f.orders.size,0);
});
test('uma cobrança aberta não pode receber outra seleção de vendas',async()=>{
 const f=fixture();await f.gerar([ids[0]]);await assert.rejects(f.gerar([ids[1]]),{status:409});assert.equal(f.orders.size,1);assert.equal(f.mem.db.Comissao[ids[1]].pix_repasse_id,undefined);
});
test('conta conectada depois não muda o recebedor de uma cobrança emitida',async()=>{
 const f=fixture(),r=await f.gerar();f.settings.active='99';f.pay(r.pagamentoId);const paid=await f.gestor.consultar(owner,r.id);assert.equal(paid.estado,'pago');assert.equal(f.requests.at(-1).token,'Bearer token-55');assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,0);
});
test('webhook e consultas repetidos baixam uma vez, sem pagar comissões ou criar cartelas',async()=>{
 const f=fixture(),r=await f.gerar();f.pay(r.pagamentoId);await Promise.all(Array.from({length:20},()=>f.gestor.webhook(r.pagamentoId)));
 assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,0);assert.equal(f.mem.db.Invoice[r.id].estado,'pago');for(const c of Object.values(f.mem.db.Comissao)){assert.equal(c.status_repasse,'recebido');assert.equal(c.recebido_pagamento_id,r.pagamentoId);assert.equal(c.status_pagamento,'pendente');}
 assert.equal((await f.gestor.consultar(owner)).estado,'pago');
});
test('valor, referência, recebedor, ambiente e método divergentes não baixam repasse',async()=>{
 for(const patch of [p=>p.total_amount='1.00',p=>p.external_reference='outro',p=>p.user_id='99',p=>p.country_code='ARG',p=>p.transactions.payments[0].payment_method.id='visa']){
  const f=fixture(),r=await f.gerar();f.pay(r.pagamentoId);patch(f.orders.get(r.pagamentoId));await assert.rejects(f.gestor.webhook(r.pagamentoId));assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);assert.equal(f.mem.db.Invoice[r.id].estado,'aberto');
 }
});
test('falha na gravação da baixa reverte saldo, vendas e cobrança; repetição conclui',async()=>{
 const f=fixture(),r=await f.gerar();f.pay(r.pagamentoId);f.mem.setFailure('Comissao.update');await assert.rejects(f.gestor.webhook(r.pagamentoId));assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);assert.equal(f.mem.db.Invoice[r.id].estado,'aberto');f.mem.setFailure('');await f.gestor.webhook(r.pagamentoId);assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,0);
});
test('resposta perdida após criar Pix recupera por referência, sem outra cobrança',async()=>{
 const f=fixture();f.settings.lost=true;const r=await f.gerar();assert.ok(r.qr);assert.equal(f.orders.size,1);assert.equal(f.requests.filter(x=>x.method==='POST'&&x.url.endsWith('/orders')).length,1);
});
test('emissão incerta persiste chave e corpo para repetir sem duplicar',async()=>{
 const f=fixture();f.settings.lost=true;f.settings.hiddenSearch=true;await assert.rejects(f.gerar());const inv=Object.values(f.mem.db.Invoice)[0],key=inv.pedido_chave;assert.equal(inv.estado,'aberto');f.settings.hiddenSearch=false;const r=await f.gerar();assert.equal(r.id,String(inv._id));assert.equal(f.mem.db.Invoice[r.id].pedido_chave,key);assert.equal(f.orders.size,1);
});
test('webhook anterior ao vínculo local recupera pelo identificador de referência',async()=>{
 const f=fixture();f.settings.lost=true;f.settings.hiddenSearch=true;await assert.rejects(f.gerar());const inv=Object.values(f.mem.db.Invoice)[0],id=[...f.orders.keys()][0];f.pay(id);assert.equal(await f.gestor.webhook(id,'repasse_'+String(inv._id)),true);assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,0);
});
test('cobrança de outro cambista não é consultada nem cancelada',async()=>{
 const f=fixture(),r=await f.gerar();await assert.rejects(f.gestor.consultar(other,r.id),{status:404});await assert.rejects(f.gestor.cancelar(other,r.id),{status:404});assert.equal(f.orders.get(r.pagamentoId).status,'action_required');
});
test('Pix aberto bloqueia baixa manual e cancelamento confirmado libera sem diminuir dívida',async()=>{
 const f=fixture(),r=await f.gerar();await assert.rejects(receberRepasse({...f.mem,id:ids[0],usuario:'admin'}),{status:409});const c=await f.gestor.cancelar(owner,r.id);assert.equal(c.estado,'cancelado');assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);assert.ok(Object.values(f.mem.db.Comissao).every(x=>!x.pix_repasse_id));await receberRepasse({...f.mem,id:ids[0],usuario:'admin'});assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,10000);
});
test('falha de cancelamento mantém vendas reservadas e não permite novo Pix',async()=>{
 const f=fixture(),r=await f.gerar();f.settings.cancelFail=true;await assert.rejects(f.gestor.cancelar(owner,r.id));assert.equal(f.mem.db.Invoice[r.id].estado,'aberto');assert.ok(f.mem.db.Comissao[ids[0]].pix_repasse_id);await f.gerar();assert.equal(f.orders.size,1);
});
test('pagamento que vence a corrida com cancelamento é conciliado, sem liberar outra dívida',async()=>{
 const f=fixture(),r=await f.gerar();f.settings.payOnCancel=true;const paid=await f.gestor.cancelar(owner,r.id);assert.equal(paid.estado,'pago');assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,0);
});
test('prazo local vencido não quita nem libera as vendas sem confirmação do provedor',async()=>{
 const f=fixture(),r=await f.gerar();f.orders.get(r.pagamentoId).transactions.payments[0].date_of_expiration=new Date(Date.now()-1000).toISOString();const p=await f.gestor.consultar(owner,r.id);assert.equal(p.vencido,true);assert.equal(p.qr,'');assert.equal(f.mem.db.Comissao[ids[0]].status_repasse,'pendente');assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);
});
test('emissão rejeitada não perde reservas; cancelamento com busca vazia permite corrigir e-mail',async()=>{
 const f=fixture();f.settings.reject=true;await assert.rejects(f.gerar());const inv=Object.values(f.mem.db.Invoice)[0];assert.equal(inv.emissao_rejeitada,true);const c=await f.gestor.cancelar(owner,String(inv._id));assert.equal(c.estado,'cancelado');f.settings.reject=false;const novo=await f.gerar();assert.notEqual(novo.id,String(inv._id));assert.equal(f.orders.size,1);
});
test('reinício e conciliação em segundo plano confirmam Pix sem depender da tela aberta',async()=>{
 const f=fixture(),r=await f.gerar();f.pay(r.pagamentoId);await f.gestor.conciliarPendentes();assert.equal(f.mem.db.Invoice[r.id].estado,'pago');assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,0);
});
test('indisponibilidade do provedor e resultado de busca ambíguo não liberam nova emissão',async()=>{
 const f=fixture(),r=await f.gerar();f.settings.readFail=true;await assert.rejects(f.gestor.consultar(owner,r.id));assert.equal(f.mem.db.Cambista[owner].pendente_repasse_centavos,15000);
 const g=fixture();g.settings.lost=true;g.settings.ambiguous=true;await assert.rejects(g.gerar());assert.equal(g.orders.size,1);assert.equal(Object.keys(g.mem.db.Invoice).length,1);
});
module.exports={fixture,owner,ids};
