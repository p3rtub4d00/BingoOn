const test=require('node:test');
const assert=require('node:assert/strict');
const {validarSenha,sessaoValida,trocarSenha,consumirCodigoMaster,origemValida}=require('../lib/senha-admin');
const {prepararAdmin}=require('../lib/credenciais-seguras');
const current='Senha-inicial-para-teste-123!',next='T9m$2Q';
function setup(){
 let row={_id:'1',usuario:'admin',senha:'$2'+current,seguranca_versao:'orig',seguranca_bootstrap_hash:require('node:crypto').createHash('sha256').update(current).digest('hex'),async save(){}};
 const Admin={findOne:async q=>q.usuario===row.usuario?{...row}:null,updateOne:async(q,u)=>{if(q._id!==row._id||q.senha!==row.senha)return {modifiedCount:0};Object.assign(row,u.$set);return {modifiedCount:1}}};
 const bcrypt={hash:async s=>'$2'+s,compare:async(s,h)=>h==='$2'+s};
 return {Admin,bcrypt,row};
}
test('alteração usa confirmação, senha atual e revoga versão anterior',async()=>{
 const {Admin,bcrypt,row}=setup(),oldSession={usuario:'admin',isAdmin:true,seguranca_versao:'orig'};
 assert.equal(await sessaoValida(Admin,oldSession),true);
 await assert.rejects(trocarSenha({Admin,bcrypt,usuario:'admin',atual:'errada',nova:next,confirmacao:next}),{status:401});
 await assert.rejects(trocarSenha({Admin,bcrypt,usuario:'admin',atual:current,nova:next,confirmacao:'errada'}),{status:400});
 await trocarSenha({Admin,bcrypt,usuario:'admin',atual:current,nova:next,confirmacao:next});
 assert.equal(await bcrypt.compare(current,row.senha),false);assert.equal(await bcrypt.compare(next,row.senha),true);
 assert.equal(await sessaoValida(Admin,oldSession),false);
 assert.equal(await sessaoValida(Admin,{...oldSession,seguranca_versao:row.seguranca_versao}),true);
 await prepararAdmin({Admin,bcrypt,senhaInicial:current});assert.equal(await bcrypt.compare(next,row.senha),true);
});
test('recuperação requer autorização e revalida sessão',async()=>{
 const {Admin,bcrypt,row}=setup();
 await assert.rejects(trocarSenha({Admin,bcrypt,usuario:'admin',nova:next,confirmacao:next,autorizarRecuperacao:async()=>{throw Error('expirado')}}));
 assert.equal(row.senha,'$2'+current);
 await trocarSenha({Admin,bcrypt,usuario:'admin',nova:next,confirmacao:next,autorizarRecuperacao:async()=>{}});
 assert.equal(await sessaoValida(Admin,{usuario:'admin',isAdmin:true,seguranca_versao:'orig'}),false);
});
test('requisições de outra origem e senhas fracas ou truncadas são rejeitadas',()=>{
 assert.equal(origemValida({get:()=> 'https://bingo.test'},'https://bingo.test'),true);
 assert.equal(origemValida({get:()=> 'https://outro.test'},'https://bingo.test'),false);
 for(const p of ['curta','a'.repeat(6),'😀'.repeat(20),'123456','654321','admin123','qwerty','senha123'])assert.throws(()=>validarSenha(p,p));
});
test('consumo exige HTTPS, licença e código; não segue redirecionamentos',async()=>{
 let call;
 const env={BINGO_MASTER_URL:'https://master.test',BINGO_MASTER_ID:'installation',BINGO_MASTER_KEY:'fake-test-key'};
 await consumirCodigoMaster('a'.repeat(64),{env,fetchImpl:async(url,opts)=>{call={url,opts};return {ok:true,json:async()=>({ok:true})}}});
 assert.equal(call.url.href,'https://master.test/api/license/consume-admin-recovery');assert.equal(call.opts.redirect,'error');
 assert.equal(JSON.parse(call.opts.body).id,'installation');
 await assert.rejects(consumirCodigoMaster('a'.repeat(64),{env,fetchImpl:async()=>({status:401,ok:false})}),{status:401});
 await assert.rejects(consumirCodigoMaster('invalid',{env}),{status:400});
});

test('limite mínimo de seis caracteres e confirmação obrigatória',()=>{
 assert.doesNotThrow(()=>validarSenha('T9m$2Q','T9m$2Q'));
 assert.throws(()=>validarSenha('T9m$2','T9m$2'),{status:400});
 assert.throws(()=>validarSenha('T9m$2Q','T9m$2Z'),{status:400});
});
