const test=require('node:test'),assert=require('node:assert/strict');
const {criarControleIndicacoes}=require('../lib/referral-gate');
const {criarLicencaMaster}=require('../lib/licenca-master');
test('flag individual, padrão desligado, perda de conexão e revogação',async()=>{
 let flag=true,fail=false;
 const create=id=>criarLicencaMaster({env:{BINGO_MASTER_URL:'https://master.example',BINGO_MASTER_ID:id,BINGO_MASTER_KEY:'fixture'},fetchImpl:async()=>{if(fail)throw Error();return{ok:true,status:200,json:async()=>({id,status:'active',dueDate:'2027-01-01',referralSimulation:id==='a'&&flag})};}});
 const a=create('a'),b=create('b');
 assert.equal((await a.consultar()).referralSimulation,true);
 assert.equal((await b.consultar()).referralSimulation,false);
 assert.equal((await criarLicencaMaster({env:{}}).consultar()).referralSimulation,false);
 fail=true;assert.equal((await a.consultar({forcar:true})).referralSimulation,false);
 fail=false;flag=false;assert.equal((await a.consultar({forcar:true})).referralSimulation,false);
});
test('o servidor bloqueia rota direta e compras, não somente botão',async()=>{
 let flag=false, force, allowed=true;
 const gate=criarControleIndicacoes({consultar:async(o)=>{force=o.forcar;return{referralSimulation:flag,operationAllowed:allowed};}});
 async function req(path,method='GET'){const out={next:false};const res={set(){},status(n){out.code=n;return this;},json(d){out.body=d;}};await gate({path,method},res,()=>out.next=true);return out;}
 assert.equal((await req('/status')).body.enabled,false);
 assert.equal((await req('/api/settle','POST')).code,403);assert.equal(force,true);
 flag=true;assert.equal((await req('/status')).body.enabled,true);assert.equal(force,false);
 assert.equal((await req('/master')).next,true);
 allowed=false;assert.equal((await req('/api/settle','POST')).next,false);
});
