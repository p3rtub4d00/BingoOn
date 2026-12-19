'use strict';
const {createHmac,createHash,randomBytes,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const conviteValidacao=require('./convite-validacao');
const {cpfNormalizado,telefoneNormalizado,criarProtecaoIdentidade}=require('./identidade');
const derivar=promisify(scrypt), opcoes={N:32768,r:8,p:1,maxmem:64*1024*1024};
const COOKIE='bo_indicacoes_v1', DURACAO=24*60*60*1000;
const erro=(status,message)=>Object.assign(new Error(message),{status});
const senhaComum=s=>/^(.)\1{5,}$/.test(s)||['123456','654321','1234567','12345678','123123','111111','000000','senha1','password','qwerty','abc123','123abc'].includes(s.toLowerCase());
const senhaValida=s=>typeof s==='string'&&s.length>=6&&Buffer.byteLength(s,'utf8')<=128;
async function hashSenha(senha){
 if(!senhaValida(senha))throw erro(400,'Use uma senha com pelo menos 6 caracteres e até 128 bytes.');
 if(senhaComum(senha))throw erro(400,'Escolha uma senha menos previsível. Evite números repetidos ou sequências comuns.');
 const sal=randomBytes(16);
 const hash=await derivar(senha,sal,32,opcoes);
 return sal.toString('hex')+':'+hash.toString('hex');
}
async function conferirSenha(senha,registro){
 if(!senhaValida(senha))return false;
 const valido=typeof registro==='string'&&/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(registro);
 const [sal,hash]=(valido?registro:'0'.repeat(32)+':'+ '0'.repeat(64)).split(':');
 const calculado=await derivar(senha,Buffer.from(sal,'hex'),32,opcoes);
 return timingSafeEqual(calculado,Buffer.from(hash,'hex'))&&valido;
}
function derivarChave(secret){
 if(typeof secret!=='string'||secret.length<32)throw Error('Chave de identificação indisponível.');
 return createHmac('sha256',secret).update('BingoOn/contas-declaradas/v1').digest('hex');
}
const hashToken=t=>createHash('sha256').update(t).digest('hex');
const tokenValido=t=>typeof t==='string'&&/^[A-Za-z0-9_-]{43}$/.test(t);
function criarServico({Conta,Sessao,segredo,agora=Date.now}){
 const p=criarProtecaoIdentidade(derivarChave(segredo));
 function identificadores(body){
  const cpf=cpfNormalizado(body?.cpf),telefone=telefoneNormalizado(body?.telefone);
  return cpf&&telefone?{cpf_hash:p.cpfHash(cpf),telefone_hash:p.telefoneHash(telefone)}:null;
 }
 function chaveLimite(body){const x=identificadores(body);return x?x.cpf_hash+':'+x.telefone_hash:'invalido';}
 async function cadastrar(body){
  const ids=identificadores(body);
  if(!ids)throw erro(400,'Informe CPF e celular válidos.');
  if(body?.declaracao!==true||body?.maior18!==true)throw erro(400,'Confirme as declarações de dados e maioridade.');
  const senha_hash=await hashSenha(body.senha);
  try{await Conta.create({...ids,cpf_final:cpfNormalizado(body.cpf).slice(-2),telefone_final:telefoneNormalizado(body.telefone).slice(-4),senha_hash,status:'declarado',criado_em:new Date(agora())});}
  catch(e){if(e?.code===11000)throw erro(409,'Não foi possível criar a conta. Se já possui cadastro, faça login.');throw e;}
  return {status:'declarado'};
 }
 async function login(body,anterior){
  const ids=identificadores(body);
  if(!ids||!senhaValida(body?.senha))throw erro(401,'Identificação ou senha inválida.');
  const conta=await Conta.findOne(ids).select('+senha_hash').lean();
  const confere=await conferirSenha(body.senha,conta?.senha_hash);
  if(!conta||conta.status!=='declarado'||!confere)throw erro(401,'Identificação ou senha inválida.');
  if(tokenValido(anterior))await Sessao.deleteOne({token_hash:hashToken(anterior)});
  const token=randomBytes(32).toString('base64url');
  await Sessao.create({token_hash:hashToken(token),conta_id:conta._id,expira_em:new Date(agora()+DURACAO)});
  return {token};
 }
 async function me(token){
  if(!tokenValido(token))throw erro(401,'Faça login.');
  const sessao=await Sessao.findOne({token_hash:hashToken(token),expira_em:{$gt:new Date(agora())}}).lean();
  if(!sessao)throw erro(401,'Faça login.');
  const conta=await Conta.findOne({_id:sessao.conta_id,status:'declarado'}).lean();
  if(!conta)throw erro(401,'Faça login.');
  let codigo=conta.codigo_indicacao;
  if(!codigo){
   for(let i=0;i<3&&!codigo;i++){
    try{
     const criado=await Conta.findOneAndUpdate({_id:conta._id,status:'declarado',codigo_indicacao:{$exists:false}},{$set:{codigo_indicacao:randomBytes(18).toString('base64url')}},{new:true}).lean();
     if(criado)codigo=criado.codigo_indicacao;
     else codigo=(await Conta.findOne({_id:conta._id,status:'declarado'}).lean())?.codigo_indicacao;
    }catch(e){if(e?.code!==11000)throw e;}
   }
  }
  if(!codigo||!/^[A-Za-z0-9_-]{24}$/.test(codigo))throw erro(503,'Não foi possível gerar seu link. Tente novamente.');
  return {status:'declarado',bonificacoesDisponiveis:false,linkIndicacao:'/indicacoes/convite/'+codigo};
 }
 async function validarConvite(codigo){
  if(typeof codigo!=='string'||!/^[A-Za-z0-9_-]{24}$/.test(codigo))throw erro(404,'Link de indicação indisponível.');
  const conta=await Conta.findOne({codigo_indicacao:codigo,status:'declarado'}).lean();
  if(!conta)throw erro(404,'Link de indicação indisponível.');
  return true;
 }
 async function logout(token){if(tokenValido(token))await Sessao.deleteOne({token_hash:hashToken(token)});}
 return {cadastrar,login,me,logout,chaveLimite,validarConvite};
}
function criarModelos(mongoose){
 const S=mongoose.Schema;
 const Conta=mongoose.models.ContaIndicacaoDeclarada||mongoose.model('ContaIndicacaoDeclarada',new S({
  cpf_hash:{type:String,required:true,select:false,immutable:true},telefone_hash:{type:String,required:true,select:false,immutable:true},
  cpf_final:{type:String,match:/^\d{2}$/,immutable:true},telefone_final:{type:String,match:/^\d{4}$/,immutable:true},
  codigo_indicacao:{type:String,match:/^[A-Za-z0-9_-]{24}$/},
  senha_hash:{type:String,required:true,select:false},status:{type:String,enum:['declarado','bloqueado'],default:'declarado',required:true},
  criado_em:{type:Date,required:true}
 },{strict:'throw'}).index({cpf_hash:1,telefone_hash:1},{unique:true}).index({telefone_hash:1}).index({codigo_indicacao:1},{unique:true,sparse:true}));
 const Sessao=mongoose.models.SessaoIndicacaoDeclarada||mongoose.model('SessaoIndicacaoDeclarada',new S({
  token_hash:{type:String,required:true,unique:true,select:false},conta_id:{type:S.Types.ObjectId,required:true,index:true},
  expira_em:{type:Date,required:true,index:{expireAfterSeconds:0}}
 },{strict:'throw'}));
 return {Conta,Sessao};
}
function lerCookie(req){
 const raw=String(req.headers?.cookie||'').split(';').map(s=>s.trim());
 const item=raw.find(s=>s.startsWith(COOKIE+'='));
 return item?item.slice(COOKIE.length+1):'';
}
function registrarContas({app,mongoose,licenca,LimiteAcesso,criarLimiteAcesso,segredo,baseURL,pagina}){
 const modelos=criarModelos(mongoose);
 let pronto,servico,recebimento;
 function getRecebimento(){return recebimento||(recebimento=conviteValidacao.criarRecebimento({segredo}));}
 function getServico(){
  if(!servico)servico=criarServico({...modelos,segredo});
  return servico;
 }
 function inicializar(){
  if(!pronto)pronto=Promise.all([modelos.Conta.createIndexes(),modelos.Sessao.createIndexes()]).catch(e=>{pronto=null;throw e;});
  return pronto;
 }
 async function ativo(forcar=true){
  try{const e=await licenca.consultar({forcar});return e.operationAllowed===true&&e.referralSimulation===true;}catch{return false;}
 }
 const cookie={httpOnly:true,secure:true,sameSite:'strict',path:'/indicacoes'};
 const responder=(res,status,body)=>res.status(status).json(body);
 const protegida=async(req,res,next)=>{
  res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow');
  if(!(await ativo()))return responder(res,403,{message:'Área de indicações indisponível.'});
  if(req.method==='POST'){
   try{if(!req.is('application/json')||req.get('origin')!==new URL(baseURL).origin)return responder(res,403,{message:'Requisição não autorizada.'});}
   catch{return responder(res,403,{message:'Requisição não autorizada.'});}
  }
  return next();
 };
 const exec=fn=>async(req,res)=>{try{await inicializar();await fn(req,res,getServico());}catch(e){responder(res,[400,401,403,404,409,429].includes(e.status)?e.status:503,{message:e.status?e.message:'Não foi possível acessar a conta. Tente novamente.'});}};
 const limiter=(namespace,maxIP,maxConta,contaGlobal=false)=>criarLimiteAcesso({Model:LimiteAcesso,namespace,maxIP,maxConta,contaGlobal,obterConta:req=>{const chave=getServico().chaveLimite(req.body);return chave==='invalido'?'':chave;}});
 app.get('/indicacoes/status',async(_,res)=>res.set('Cache-Control','no-store').json({enabled:await ativo(false),bonificacoesDisponiveis:false}));
 app.get('/indicacoes',protegida,(_,res)=>res.sendFile(pagina));
 app.get('/indicacoes/convite/:codigo',protegida,exec(async(req,res,s)=>{
  await s.validarConvite(req.params.codigo);
  return res.sendFile(require('node:path').join(require('node:path').dirname(pagina),'convite.html'));
 }));
 // Validação de indicação sem compra, sem identificação do convidado e sem saldo.
 const limitarConvite=namespace=>criarLimiteAcesso({Model:LimiteAcesso,namespace,maxIP:60,maxConta:20,obterConta:req=>req.params.codigo});
 app.post('/indicacoes/convite/:codigo/verificar',protegida,limitarConvite('indicacoes-convite-verificar'),exec(async(req,res,s)=>{
  await s.validarConvite(req.params.codigo);
  const token=getRecebimento().emitir(req.params.codigo);
  res.cookie(conviteValidacao.COOKIE,token,{...conviteValidacao.OPCOES_COOKIE,maxAge:conviteValidacao.DURACAO});
  responder(res,200,{reconhecido:true,bonificacoesDisponiveis:false});
 }));
 app.get('/indicacoes/convite/:codigo/status',protegida,limitarConvite('indicacoes-convite-status'),exec(async(req,res,s)=>{
  await s.validarConvite(req.params.codigo);
  const codigo=getRecebimento().ler(conviteValidacao.lerCookieConvite(req));
  responder(res,200,{reconhecido:codigo===req.params.codigo,bonificacoesDisponiveis:false});
 }));
 app.post('/indicacoes/api/cadastrar',protegida,limiter('indicacoes-cadastro',12,4),exec(async(req,res,s)=>responder(res,201,await s.cadastrar(req.body))));
 app.post('/indicacoes/api/login',protegida,limiter('indicacoes-login',30,8,true),exec(async(req,res,s)=>{
  const {token}=await s.login(req.body,lerCookie(req));
  res.cookie(COOKIE,token,{...cookie,maxAge:DURACAO});responder(res,200,{status:'declarado',bonificacoesDisponiveis:false});
 }));
 app.get('/indicacoes/api/me',protegida,exec(async(req,res,s)=>responder(res,200,await s.me(lerCookie(req)))));
 app.post('/indicacoes/api/logout',protegida,exec(async(req,res,s)=>{await s.logout(lerCookie(req));res.clearCookie(COOKIE,cookie);responder(res,200,{ok:true});}));
}
module.exports={criarServico,hashSenha,conferirSenha,registrarContas,criarModelos,derivarChave};
