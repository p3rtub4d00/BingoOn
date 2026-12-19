const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createDemo}=require('./server.cjs');
const path=require('node:path');
test('fluxo de indicação fictícia ponta a ponta: confirmação, limites, repetição, especial, cancelamento e Master',async()=>{
 const {server}=createDemo({adminKey:'test-key',masterPage:path.join(__dirname,'shared.html')});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 async function call(route,key,data){
  const r=await fetch(base+'/api/'+route,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+(key||''),'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});
  return {status:r.status,...await r.json()};
 }
 try {
  const a=await call('accounts','',{}), b=await call('accounts','',{referral:a.code});
  assert.equal(b.indicatedBy,true);
  assert.equal((await call('accounts',a.token,{referral:a.code})).indicatedBy,false);
  assert.equal((await call('master','wrong')).status,401);
  assert.equal((await call('master','test-key',{enabled:true,cap:5})).settings.cap,5);
  await call('orders',b.token,{id:'pending-01',kind:'regular',quantity:10});
  assert.equal((await call('me',a.token)).balance,0);
  assert.equal((await call('settle',a.token,{id:'pending-01',status:'confirmed'})).status,404);
  await call('settle',b.token,{id:'pending-01',status:'confirmed'});
  await call('settle',b.token,{id:'pending-01',status:'confirmed'});
  assert.equal((await call('me',a.token)).balance,5);
  assert.equal((await call('orders',b.token,{id:'pending-01',kind:'regular',quantity:99})).status,409);
  await call('orders',b.token,{id:'second-001',kind:'regular',quantity:10});
  await call('settle',b.token,{id:'second-001',status:'confirmed'});
  assert.equal((await call('me',a.token)).balance,5);
  const c=await call('accounts','',{referral:a.code});
  for(const [id,kind,status] of [['special-01','special','confirmed'],['cancel-001','regular','cancelled']]){
   await call('orders',c.token,{id,kind,quantity:100});
   await call('settle',c.token,{id,status});
  }
  await call('settle',c.token,{id:'cancel-001',status:'confirmed'});
  assert.equal((await call('me',a.token)).balance,5);
  assert.equal((await call('me',c.token)).firstRegular,false);
  await call('master','test-key',{enabled:true,cap:100});
  await call('orders',c.token,{id:'regular-01',kind:'regular',quantity:100});
  await call('settle',c.token,{id:'regular-01',status:'confirmed'});
  assert.equal((await call('me',a.token)).balance,105);
  const d=await call('accounts','',{referral:a.code});
  await call('master','test-key',{enabled:false,cap:100});
  await call('orders',d.token,{id:'disabled-1',kind:'regular',quantity:10});
  await call('settle',d.token,{id:'disabled-1',status:'confirmed'});
  assert.equal((await call('master','test-key')).bonuses,105);
  assert.equal((await call('master','test-key')).history.length,2);
  const invalid=await call('accounts','',{referral:'invalid'});
  assert.equal(invalid.indicatedBy,false);
  assert.equal((await call('orders',invalid.token,{id:'invalid-01',kind:'regular',quantity:-1})).status,400);
  assert.equal((await fetch(base+'/')).status,200);
  assert.equal((await fetch(base+'/master')).status,200);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
