const {createHash,timingSafeEqual}=require('node:crypto');
function criarAutorizacaoPublicidade(env=process.env){
 return function checkPublicidadeMaster(req,res,next){
  const key=env.BINGO_MASTER_KEY;
  const header=req.headers?.authorization;
  if(typeof key!=='string'||key.length<32||!env.BINGO_MASTER_URL||typeof header!=='string'||header.length>1024||!header.startsWith('Bearer '))return res.status(403).json({success:false,message:'Publicidade é gerenciada exclusivamente pelo painel Master.'});
  const digest=value=>createHash('sha256').update(value).digest();
  if(!timingSafeEqual(digest(header.slice(7)),digest(key)))return res.status(403).json({success:false,message:'Acesso exclusivo do Master.'});
  next();
 };
}
module.exports={criarAutorizacaoPublicidade};
