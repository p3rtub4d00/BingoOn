// Only an explicitly enabled, active centrally managed license may enable the simulation.
function criarControleIndicacoes(licenca) {
 return async(req,res,next)=>{
  res.set('Cache-Control','no-store');
  let enabled=false;
  try {
   const state=await licenca.consultar({forcar:req.path!=='/status'});
   enabled=state.referralSimulation===true && state.operationAllowed===true;
  } catch {}
  if(req.path==='/status' && req.method==='GET')return res.json({enabled});
  if(!enabled)return res.status(403).json({error:'Simulação de indicações desativada pelo Master.'});
  return next();
 };
}
module.exports={criarControleIndicacoes};
