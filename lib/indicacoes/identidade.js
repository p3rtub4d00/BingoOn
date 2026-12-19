'use strict';
const {createHmac,randomBytes,timingSafeEqual}=require('node:crypto');
function erro(status,message){return Object.assign(new Error(message),{status});}
function cpfNormalizado(valor){
 if(typeof valor!=='string'||!/^\d{11}$|^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(valor))return null;
 const cpf=valor.replace(/\D/g,'');
 if(/^(\d)\1{10}$/.test(cpf))return null;
 for(const tamanho of [9,10]){
  const soma=[...cpf.slice(0,tamanho)].reduce((n,d,i)=>n+Number(d)*(tamanho+1-i),0);
  if((soma*10%11)%10!==Number(cpf[tamanho]))return null;
 }
 return cpf;
}
function telefoneNormalizado(valor){
 if(typeof valor!=='string'||!/^\d{11}$|^\(\d{2}\) ?\d{5}-\d{4}$/.test(valor))return null;
 const telefone=valor.replace(/\D/g,'');
 return /^[1-9][1-9]9\d{8}$/.test(telefone)?telefone:null;
}
function criarProtecaoIdentidade(segredo){
 if(typeof segredo!=='string'||!/^[a-fA-F0-9]{64}$/.test(segredo)||/^([a-fA-F0-9])\1{63}$/.test(segredo))throw Error('INDICACOES_ID_SECRET precisa ser uma chave hexadecimal de 32 bytes gerada com fonte criptográfica.');
 const chave=Buffer.from(segredo,'hex');
 const digest=(tipo,valor)=>createHmac('sha256',chave).update('bingoon/indicacoes/v1/'+tipo+'\0'+valor).digest('hex');
 const cpfHash=cpf=>digest('cpf',cpf);
 const telefoneHash=telefone=>digest('telefone',telefone);
 const codigoHash=codigo=>digest('codigo',codigo);
 const sujeitoHash=sujeito=>digest('sujeito',sujeito);
 function gerarCodigo(){return randomBytes(32).toString('base64url');}
 function conferirCodigo(codigo,hash){
  if(typeof codigo!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(codigo)||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))return false;
  return timingSafeEqual(Buffer.from(codigoHash(codigo),'hex'),Buffer.from(hash,'hex'));
 }
 return {cpfHash,telefoneHash,codigoHash,sujeitoHash,gerarCodigo,conferirCodigo};
}
// Esta camada só aceita prova produzida por um verificador de titularidade confiável.
// Não deve ser montada em rota pública sem proteção de tentativas, sessão e auditoria.
// Não há integração com pagamentos, cartelas ou dados fictícios.
function criarCadastroSeguro({Conta,verificarTitularidade,segredo,agora=()=>Date.now()}){
 if(!Conta||typeof Conta.create!=='function'||typeof Conta.findOne!=='function'||typeof verificarTitularidade!=='function')throw Error('Persistência e verificação de identidade obrigatórias.');
 const p=criarProtecaoIdentidade(segredo);
 async function cadastrar({cpf,telefone,prova}={}){
  const c=cpfNormalizado(cpf),f=telefoneNormalizado(telefone);
  if(!c||!f)throw erro(400,'Confira o CPF e o celular.');
  if(typeof prova!=='string'||prova.length<16||prova.length>4096)throw erro(403,'Identificação não verificada.');
  // A integração confiável deve verificar titularidade de ambos os dados, idade e consumo único da prova.
  const v=await verificarTitularidade(prova);
  const idadeProva=agora()-Number(v?.verificadoEm);
  if(v?.titularidadeConfirmada!==true||v?.maiorDeIdade!==true||cpfNormalizado(v?.cpf)!==c||telefoneNormalizado(v?.telefone)!==f||typeof v?.sujeito!=='string'||v.sujeito.length<8||v.sujeito.length>256||!Number.isFinite(idadeProva)||idadeProva<0||idadeProva>300000)throw erro(403,'Identificação não verificada.');
  const codigo=p.gerarCodigo();
  try{
   const conta=await Conta.create({cpf_hash:p.cpfHash(c),telefone_hash:p.telefoneHash(f),sujeito_hash:p.sujeitoHash(v.sujeito),codigo_hash:p.codigoHash(codigo),verificado_em:new Date(v.verificadoEm),bloqueado:false});
   return {id:String(conta._id),codigo};
  }catch(e){if(e?.code===11000)throw erro(409,'Não foi possível criar a conta. Use o acesso cadastrado ou solicite ajuda.');throw e;}
 }
 async function autenticar({tipo,identificacao,codigo}={}){
  const valor=tipo==='cpf'?cpfNormalizado(identificacao):tipo==='telefone'?telefoneNormalizado(identificacao):null;
  if(!valor||typeof codigo!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(codigo))throw erro(401,'Identificação ou código inválido.');
  const filtro=tipo==='cpf'?{cpf_hash:p.cpfHash(valor)}:{telefone_hash:p.telefoneHash(valor)};
  const conta=await Conta.findOne(filtro).select('+codigo_hash');
  const confere=p.conferirCodigo(codigo,conta?.codigo_hash||'0'.repeat(64));
  if(!conta||conta.bloqueado!==false||!confere)throw erro(401,'Identificação ou código inválido.');
  return {id:String(conta._id)};
 }
 return {cadastrar,autenticar};
}
function criarModeloConta(mongoose){
 const nome='ContaIndicacao';
 if(mongoose.models[nome])return mongoose.models[nome];
 const hash={type:String,required:true,match:/^[a-f0-9]{64}$/,select:false};
 const schema=new mongoose.Schema({
  cpf_hash:{...hash,unique:true,immutable:true},
  telefone_hash:{...hash,unique:true,immutable:true},
  sujeito_hash:{...hash,unique:true,immutable:true},
  codigo_hash:{...hash},
  verificado_em:{type:Date,required:true},
  bloqueado:{type:Boolean,default:false,required:true}
 },{timestamps:true,strict:'throw'});
 return mongoose.model(nome,schema);
}
module.exports={cpfNormalizado,telefoneNormalizado,criarProtecaoIdentidade,criarCadastroSeguro,criarModeloConta};
