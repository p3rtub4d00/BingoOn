'use strict';
const {cpfNormalizado,telefoneNormalizado,criarProtecaoIdentidade}=require('./identidade');
const {criarModelos,derivarChave}=require('./contas');
const {diagnosticarIndicacoes}=require('./diagnostico');
const erro=(status,message)=>Object.assign(Error(message),{status});
function criarAdministracao({Conta,Sessao,segredo,registrarAuditoria=()=>{}}){
 const p=criarProtecaoIdentidade(derivarChave(segredo));
 async function listar({pagina=1,cpf='',telefone=''}={}){
  if(!Number.isSafeInteger(pagina)||pagina<1||pagina>10000)throw erro(400,'Página inválida.');
  const filtro={};
  if(cpf!==''){const c=cpfNormalizado(cpf);if(!c)throw erro(400,'Informe um CPF válido para buscar.');filtro.cpf_hash=p.cpfHash(c);}
  if(telefone!==''){const t=telefoneNormalizado(telefone);if(!t)throw erro(400,'Informe um celular válido para buscar.');filtro.telefone_hash=p.telefoneHash(t);}
  const limite=25;
  const [total,registros]=await Promise.all([Conta.countDocuments(filtro),Conta.find(filtro).select('_id status criado_em cpf_final telefone_final').sort({_id:-1}).skip((pagina-1)*limite).limit(limite).lean()]);
  return {total,pagina,limite,contas:registros.map(x=>({id:String(x._id),status:x.status,criadoEm:x.criado_em,cpfFinal:/^\d{2}$/.test(x.cpf_final||'')?x.cpf_final:null,telefoneFinal:/^\d{4}$/.test(x.telefone_final||'')?x.telefone_final:null,podeExcluir:x.status==='declarado'}))};
 }
 async function excluir({id,confirmar}={},operador){
  if(typeof id!=='string'||!/^[a-f0-9]{24}$/.test(id)||confirmar!==true)throw erro(400,'Confirmação de exclusão inválida.');
  if(typeof operador!=='string'||!operador)throw erro(403,'Sessão administrativa inválida.');
  // Exclusivamente o modelo isolado de contas declaradas. Nunca toca em Venda,
  // prêmio, conta verificada ou qualquer outra coleção financeira.
  const r=await Conta.deleteOne({_id:id,status:'declarado'});
  if(r.deletedCount!==1)throw erro(404,'Conta declarada não encontrada ou não elegível para exclusão.');
  // Não há acesso sem a conta mesmo que a limpeza de sessão falhe (me verifica a conta).
  let sessoesRemovidas=true;
  try{await Sessao.deleteMany({conta_id:id});}catch{sessoesRemovidas=false;}
  registrarAuditoria({acao:'excluir-conta-declarada',id,operador,sessoesRemovidas});
  return {ok:true,sessoesRemovidas};
 }
 return {listar,excluir};
}
function registrarAdministracao({app,mongoose,checkAdmin,segredo,baseURL,pagina}){
 const modelos=criarModelos(mongoose);
 let servico;let pronto;
 function inicializar(){
  if(!pronto)pronto=Promise.all([modelos.Conta.createIndexes(),modelos.Sessao.createIndexes()]).catch(e=>{pronto=null;throw e;});
  if(!servico)servico=criarAdministracao({...modelos,segredo,registrarAuditoria:d=>console.info('[indicacoes-admin]',JSON.stringify(d))});
  return pronto;
 }
 function origem(req,res,next){
  res.set('Cache-Control','no-store');
  try{if(!req.is('application/json')||req.get('origin')!==new URL(baseURL).origin)return res.status(403).json({message:'Requisição não autorizada.'});}
  catch{return res.status(403).json({message:'Requisição não autorizada.'});}
  return next();
 }
 const action=fn=>async(req,res)=>{
  try{await inicializar();res.json(await fn(req,servico));}
  catch(e){const status=[400,403,404,409].includes(e.status)?e.status:503;res.status(status).json({message:status===503?'Não foi possível concluir a operação.':e.message});}
 };
 app.get('/admin/indicacoes',checkAdmin,(_,res)=>{res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow');res.sendFile(pagina);});
 app.post('/admin/api/indicacoes/diagnostico',checkAdmin,origem,async(_,res)=>{
  try{res.json(await diagnosticarIndicacoes());}
  catch{res.status(503).json({message:'Diagnóstico indisponível.'});}
 });
 app.post('/admin/api/indicacoes/contas/listar',checkAdmin,origem,action((req,s)=>s.listar(req.body)));
 app.post('/admin/api/indicacoes/contas/excluir',checkAdmin,origem,action((req,s)=>s.excluir(req.body,req.session?.usuario)));
}
module.exports={criarAdministracao,registrarAdministracao};
