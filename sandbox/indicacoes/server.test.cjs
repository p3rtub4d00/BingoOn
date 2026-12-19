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
  assert.equal((await call('accounts','',{cpf:'98765432100',phone:'11900000000'})).status,400);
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

test('rota no site normal usa autorização administrativa e link privado de simulação',async()=>{
 const http=require('node:http');
 const {handler}=createDemo({accessKey:'private-test-link',adminCheck:req=>req.session?.isAdmin===true,masterPage:path.join(__dirname,'admin.html')});
 // Simulate the mounted Express route and its already parsed JSON/session.
 const server=http.createServer(async(req,res)=>{
  if(!req.url.startsWith('/indicacoes-teste/')){res.writeHead(404);return res.end();}
  req.url=req.url.slice('/indicacoes-teste'.length);
  req.session={isAdmin:req.headers.cookie==='admin=fixture'};
  if(req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;req.body=JSON.parse(raw);}
  return handler(req,res);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port+'/indicacoes-teste/';
 async function request(route,headers={},data){
  const r=await fetch(base+route,{redirect:'manual',method:data?'POST':'GET',headers:{'Content-Type':'application/json',...headers},...(data?{body:JSON.stringify(data)}:{})});
  return {r,body:r.headers.get('content-type')?.includes('json')?await r.json():await r.text()};
 }
 try{
  assert.equal((await request('master')).r.status,302);
  assert.equal((await request('api/master')).r.status,401);
  assert.equal((await request('api/accounts',{},{})).r.status,403);
  const admin={Cookie:'admin=fixture'};
  assert.equal((await request('master',admin)).r.status,200);
  const m=await request('api/master',admin);
  assert.equal(m.body.testPath,'/indicacoes-teste/#access=private-test-link');
  assert.equal(m.r.headers.get('cache-control'),'no-store');
  assert.equal((await request('api/master',admin,{enabled:true,cap:10})).r.status,403);
  assert.equal((await request('api/master',{...admin,'X-Demo-Operation':'1'},{enabled:true,cap:10})).body.settings.cap,10);
  const invite={'X-Demo-Access':'private-test-link'};
  // Synthetic checksum-valid fixture, not a person's identity.
  const makeCpf=base=>{
    let v=base;
    for(const n of [9,10])v+=String(([...v].reduce((sum,d,i)=>sum+Number(d)*(n+1-i),0)*10%11)%10);
    return v;
  };
  const cpf=makeCpf('987654321'), phone='11900000000';
  const formattedCpf=cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4');
  assert.equal((await request('api/accounts',invite,{cpf:'11111111111',phone})).r.status,400);
  assert.equal((await request('api/accounts',invite,{cpf,phone:'11800000000'})).r.status,400);
  assert.equal((await request('api/accounts',{}, {cpf,phone})).r.status,403);
  const valid=await request('api/accounts',invite,{cpf:formattedCpf,phone:'(11) 90000-0000'});
  assert.equal(valid.r.status,201);
  assert.ok(valid.body.code);
  assert.ok(!JSON.stringify(valid.body).includes(cpf));
  assert.ok(!JSON.stringify(valid.body).includes(phone));
  assert.equal((await request('api/accounts',invite,{cpf,phone:'21900000000'})).r.status,409);
  assert.equal((await request('api/accounts',invite,{cpf:makeCpf('876543219'),phone})).r.status,409);
  for(const [kind,value] of [['cpf',cpf],['phone',phone]]) {
    assert.equal((await request('api/login',invite,{kind,value,recovery:'wrong'})).r.status,401);
    const login=await request('api/login',invite,{kind,value,recovery:valid.body.recovery});
    assert.equal(login.r.status,200);
    assert.equal(login.body.code,valid.body.code);
  }

  const a=(await request('api/accounts',invite,{cpf:'00000000001',phone:'00000000001'})).body;
  const b=(await request('api/accounts',invite,{referral:a.code,cpf:'00000000002',phone:'00000000002'})).body;
  const auth={...invite,Authorization:'Bearer '+b.token};
  await request('api/orders',auth,{id:'purchase-01',kind:'regular',quantity:5});
  await request('api/settle',auth,{id:'purchase-01',status:'confirmed'});
  assert.equal((await request('api/me',{...invite,Authorization:'Bearer '+a.token})).body.balance,5);
  assert.equal((await request('api/accounts',invite,{cpf:'00000000001',phone:'00000000003'})).r.status,409);
  assert.equal((await request('api/login',invite,{kind:'cpf',value:'00000000001',recovery:'wrong'})).r.status,401);
  for(const kind of ['cpf','phone']){
    const result=await request('api/login',invite,{kind,value:'00000000001',recovery:a.recovery});
    assert.equal(result.body.balance,5);
    const room=await request('api/room',{...invite,Authorization:'Bearer '+result.body.token});
    assert.equal(room.body.cards.length,5);
    assert.equal(room.body.simulation,true);
  }
  assert.equal((await request('api/orders',auth,{id:'too-small',kind:'regular',quantity:4})).r.status,400);

  assert.equal((await request('api/me',{Authorization:'Bearer '+a.token})).r.status,403);
  assert.equal((await request('api/master',invite)).r.status,401);
  assert.equal((await request('')).r.status,200);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
