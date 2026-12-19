const crypto=require('node:crypto');
const QRCode=require('qrcode');
function criarValidacaoComprovante({Vencedor,origin,secret,agora=()=>new Date()}){
 let base;try{const u=new URL(origin);if(u.protocol==='https:'&&!u.username&&!u.password)base=u.origin;}catch{}
 const configured=Boolean(base&&typeof secret==='string'&&secret.length>=32);
 const assinatura=id=>crypto.createHmac('sha256',secret).update('BingoOn:premio:v1:'+base+':'+id).digest('hex');
 const autorizado=(id,token)=>configured&&/^[a-f0-9]{24}$/.test(id||'')&&/^[a-f0-9]{64}$/.test(token||'')&&crypto.timingSafeEqual(Buffer.from(token,'hex'),Buffer.from(assinatura(id),'hex'));
 function link(p){const id=String(p._id);return configured&&['Pendente','Pago'].includes(p.status_pagamento)&&/^[a-f0-9]{24}$/.test(id)?base+'/validar-premio/'+id+'/'+assinatura(id):null;}
 function dados(p){const url=link(p);if(!url)return{};const qr=QRCode.create(url,{errorCorrectionLevel:'M'});const rows=Array.from({length:qr.modules.size},(_,y)=>Array.from({length:qr.modules.size},(_,x)=>qr.modules.get(y,x)?'1':'0').join(''));return{validacao_url:url,validacao_qr:rows};}
 function resumo(p,admin){const parts=String(p.nome||'').trim().split(/\s+/);const name=admin?String(p.nome||''):[parts[0],...parts.slice(1).map(s=>s[0]+'.')].join(' ');const phone=String(p.telefone||'').replace(/\D/g,'');return{registro:String(p._id),sorteio:p.sorteio_id,cartela:p.cartela_id||'',nome:name,telefone:admin?phone:phone?'•••• '+phone.slice(-4):'',premio:p.premio,valor:Number.isFinite(p.valor_premio)?p.valor_premio:null,status:p.status_pagamento,dataPremio:p.timestamp,dataPagamento:p.data_pagamento||null,consultadoEm:agora().toISOString(),dadosCompletos:Boolean(admin)};}
 async function consultar(id,token,admin=false){if(!configured)return{status:503,body:{success:false,message:'Validação temporariamente indisponível. Consulte a administração.'}};if(!autorizado(id,token))return{status:404,body:{success:false,message:'Comprovante não encontrado ou código inválido.'}};const p=await Vencedor.findById(id).lean();if(!p||!['Pendente','Pago'].includes(p.status_pagamento))return{status:404,body:{success:false,message:'Comprovante não encontrado ou código inválido.'}};return{status:200,body:{success:true,premio:resumo(p,admin)}};}
 function registrar({app,path,root,limitar,verificarAdmin=async()=>false}){
  app.get('/validar-premio/:id/:token',(req,res)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}).sendFile(path.join(root,'validar-premio.html'));});
  app.get('/api/comprovantes/:id/:token',(req,res,next)=>{res.set({'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer'});if(!configured)return res.status(503).json({success:false,message:'Validação temporariamente indisponível.'});if(!autorizado(req.params.id,req.params.token))return res.status(404).json({success:false,message:'Comprovante não encontrado ou código inválido.'});next();},limitar,async(req,res)=>{res.set({'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'});try{const r=await consultar(req.params.id,req.params.token,await verificarAdmin(req));res.status(r.status).json(r.body);}catch{res.status(503).json({success:false,message:'Não foi possível consultar o registro. Tente novamente.'});}});
 }
 return{dados,link,consultar,registrar,autorizado};
}
module.exports={criarValidacaoComprovante};
