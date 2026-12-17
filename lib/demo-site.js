const path=require('node:path');
function registrarDemo({app,express,licenca,root}){
 const autorizado=async(req,res,next)=>{
  res.set('Cache-Control','no-store');
  const estado=await licenca.consultar();
  if(estado.demoMode!==true||!['active','standalone'].includes(estado.status))return res.status(403).type('html').send('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Demonstração indisponível</title><h1>Demonstração desativada</h1><p>Esta área de teste só fica disponível quando o Master ativa a demonstração.</p><a href="/">Voltar ao site</a></html>');
  next();
 };
 app.use('/demonstracao',autorizado);
 app.get(['/demonstracao','/demonstracao/admin','/demonstracao/cambista','/demonstracao/cartelas','/demonstracao/jogar'],(req,res)=>res.sendFile(path.join(root,'index.html')));
 app.use('/demonstracao',express.static(root,{index:false,maxAge:0}));
 for(const route of ['/admin/login.html','/cambista/login','/cambista/login.html'])app.get(route,(req,res,next)=>{
  if(licenca.status().demoMode===true&&req.query.real!=='1')return res.redirect('/demonstracao/'+(route.startsWith('/admin')?'admin':'cambista'));
  next();
 });
}
module.exports={registrarDemo};
