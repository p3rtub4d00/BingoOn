const { randomUUID } = require('node:crypto');
const erro=(status,message)=>Object.assign(new Error(message),{status});
function validarSenha(nova,confirmacao){
    if(typeof nova!=='string'||nova.length<6||Buffer.byteLength(nova,'utf8')>72||nova!==confirmacao||!nova.trim())throw erro(400,'Use uma senha de pelo menos 6 caracteres, com até 72 bytes, e confirme corretamente.');
    if(/^(.)\1+$/.test(nova)||/^(?:admin|password|senha|1234567890)+$/i.test(nova)||/^(?:123456(?:7(?:8(?:9(?:0)?)?)?)?|654321|abcdef|qwerty|admin\d*|senha\d*|password\d*)$/i.test(nova.trim()))throw erro(400,'Escolha uma senha difícil de adivinhar.');
}
function origemValida(req,base){try{return new URL(base).protocol==='https:'&&req.get('origin')===new URL(base).origin;}catch{return false;}}
async function sessaoValida(Admin,sessao){
    if(sessao?.isAdmin!==true||typeof sessao.usuario!=='string')return false;
    try{const admin=await Admin.findOne({usuario:sessao.usuario});return !!admin&&(admin.seguranca_versao||'legado')===(sessao.seguranca_versao||'legado');}catch{return false;}
}
async function consumirCodigoMaster(codigo,{env=process.env,fetchImpl=globalThis.fetch}={}){
    if(typeof codigo!=='string'||! /^[a-f0-9]{64}$/.test(codigo))throw erro(400,'Código de recuperação inválido.');
    if(!env.BINGO_MASTER_URL||!env.BINGO_MASTER_ID||!env.BINGO_MASTER_KEY)throw erro(503,'Instalação não conectada ao Master.');
    const base=new URL(env.BINGO_MASTER_URL);
    if(base.protocol!=='https:'||base.username||base.password)throw erro(503,'Conexão com Master indisponível.');
    const r=await fetchImpl(new URL('/api/license/consume-admin-recovery',base.origin),{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json'},body:JSON.stringify({id:env.BINGO_MASTER_ID,key:env.BINGO_MASTER_KEY,codigo})});
    if(!r.ok){if([400,401,403,404].includes(r.status))throw erro(401,'Código inválido, expirado ou já utilizado.');throw erro(503,'Master indisponível.');}
    const data=await r.json();if(data.ok!==true)throw erro(503,'Resposta inválida do Master.');
}
async function trocarSenha({Admin,bcrypt,usuario,atual,nova,confirmacao,autorizarRecuperacao}){
    validarSenha(nova,confirmacao);
    const admin=await Admin.findOne({usuario});
    if(!admin)throw erro(401,'Credenciais inválidas.');
    if(autorizarRecuperacao){await autorizarRecuperacao();}
    else if(typeof atual!=='string'||Buffer.byteLength(atual,'utf8')>72||!await bcrypt.compare(atual,admin.senha))throw erro(401,'Senha atual incorreta.');
    if(await bcrypt.compare(nova,admin.senha))throw erro(400,'Escolha uma senha diferente da atual.');
    const senha=await bcrypt.hash(nova,12),seguranca_versao=randomUUID();
    const result=await Admin.updateOne({_id:admin._id,senha:admin.senha},{$set:{senha,seguranca_versao}});
    if(result.modifiedCount!==1)throw erro(409,'A senha foi alterada em outra sessão. Recomece o processo.');
}
module.exports={validarSenha,origemValida,sessaoValida,consumirCodigoMaster,trocarSenha};
