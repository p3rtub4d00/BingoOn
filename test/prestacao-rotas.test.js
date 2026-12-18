const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const prestacao=require('../lib/prestacao-cambista');
function fixture(){
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');const start=source.indexOf("app.post('/admin/api/cambistas/adicionar-creditos'");const end=source.indexOf("app.get('/admin/api/comissoes'",start);
 const routes={},writes=[],auth=()=>{};let current=null;
 const scope={checkAdmin:auth,process:{env:{BASE_URL:'https://bingo.example'}},URL,prestacaoCambista:prestacao,
  app:{get(p,guard,handler){assert.equal(guard,auth);routes['GET '+p]=handler;},post(p,guard,handler){assert.equal(guard,auth);routes['POST '+p]=handler;}},
  Config:{findOne:async()=>current,findOneAndUpdate:async(q,u)=>{writes.push(u);current={valor:u.$set.valor};}},Cambista:{findByIdAndUpdate:async(id,u)=>{writes.push(u);return {_id:id};}}};
 vm.runInNewContext(source.slice(start,end),scope);
 return {writes,async call(method,url,body,origin='https://bingo.example'){
  const res={code:200,status(c){this.code=c;return this;},json(d){this.data=d;}};
  await routes[method+' '+url]({body,session:{usuario:'admin'},get:k=>k==='Origin'?origin:undefined,is:t=>t==='application/json'},res);return res;
 }};
}
test('comissão padrão começa em 30% e aceita 0%, 20% e 100% para próximas vendas',async()=>{
 const f=fixture();const url='/admin/api/cambistas/comissao';assert.equal((await f.call('GET',url)).data.percentual,30);
 for(const percentual of [0,20,100]){const r=await f.call('POST',url,{percentual});assert.equal(r.code,200);assert.equal((await f.call('GET',url)).data.percentual,percentual);}
});
test('porcentagem inválida e requisição de outro site não gravam configurações',async()=>{
 const f=fixture(),url='/admin/api/cambistas/comissao';for(const percentual of [-1,101,{},null,''])assert.equal((await f.call('POST',url,{percentual})).code,400);
 assert.equal((await f.call('POST',url,{percentual:20},'https://outro.example')).code,403);assert.equal(f.writes.length,0);
});
test('limites inválidos são recusados, zero permite sem limite e alterações registram administrador',async()=>{
 const f=fixture(),url='/admin/api/cambistas/limite',cambistaId='1234567890abcdef12345678';
 for(const limite of [-1,Infinity,'',null,{},0.001])assert.equal((await f.call('POST',url,{cambistaId,limite})).code,400);
 assert.equal((await f.call('POST',url,{cambistaId,limite:0})).code,200);assert.equal(f.writes[0].$set.limite_repasse_centavos,0);assert.equal(f.writes[0].$set.limite_alterado_por,'admin');
 assert.equal((await f.call('POST',url,{cambistaId,limite:100},'https://outro.example')).code,403);
});
test('sessão de cambista bloqueado é recusada no próximo acesso e falha de consulta não libera acesso',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');const start=source.indexOf('async function checkCambista(');const end=source.indexOf("app.get('/cambista/login'",start);
 for(const mode of ['ativo','inativo','erro']){
  let next=0;const req={session:{isCambista:true,cambistaId:'seller'}};const res={status(c){this.code=c;return this;},json(d){this.data=d;}};
  const scope={Cambista:{findOne:async()=>{if(mode==='erro')throw Error('db');return mode==='ativo'?{ativo:true}:null;}}};vm.runInNewContext(source.slice(start,end),scope);await scope.checkCambista(req,res,()=>next++);assert.equal(next,mode==='ativo'?1:0);if(mode==='inativo')assert.equal(req.session.isCambista,false);if(mode==='erro')assert.equal(res.code,503);
 }
});
