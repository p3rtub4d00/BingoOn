// Execute on the running installation, with its existing MONGO_URI.
// Only the three test commissions shown on 17 December are accepted.
const mongoose=require('mongoose');
async function main(){
 if(!process.env.MONGO_URI)throw Error('MONGO_URI da instalação não está disponível.');
 await mongoose.connect(process.env.MONGO_URI);
 try{
  const db=mongoose.connection.db;
  const marker='limpeza-teste-admin-2026-12-17-15100';
  const archive=db.collection('limpezas_comissoes_teste');
  await archive.createIndex({chave:1},{unique:true});
  const session=await mongoose.startSession();
  try{await session.withTransaction(async()=>{
   if(await archive.findOne({chave:marker},{session})){console.log('Limpeza já executada. Nenhuma alteração.');return;}
   const c=await db.collection('cambistas').findOne({usuario:'admin'},{session});
   if(!c)throw Error('Cambista admin não encontrado. Nenhuma alteração.');
   const contas=await db.collection('comissaos').find({cambista_id:c._id},{session}).toArray();
   // Mongoose pluralization can differ across installations: inspect the actual collection.
   const alternative=contas.length?contas:await db.collection('comissoes').find({cambista_id:c._id},{session}).toArray();
   const collection=contas.length?'comissaos':'comissoes';
   const rows=alternative;
   const manual=rows.filter(x=>x.origem==='manual'),online=rows.filter(x=>x.origem!=='manual');
   const values=manual.map(x=>Math.round(x.valor_venda*100)).sort((a,b)=>a-b);
   if(rows.length!==3||JSON.stringify(values)!=='[5000,10000]'||online.length!==1||Math.round(online[0].valor_venda*100)!==100||rows.reduce((s,x)=>s+Math.round(x.valor_comissao*100),0)!==4530||rows.some(x=>new Date(x.timestamp)>new Date('2026-12-18T01:10:00Z')))
    throw Error('Os dados diferem dos três testes apresentados. Limpeza interrompida para preservar vendas novas.');
   const names=await db.collection('vendas').find({_id:{$in:rows.map(x=>x.venda_id)}},{session}).toArray();
   if(JSON.stringify(names.map(x=>x.nome_jogador).sort())!==JSON.stringify(['Rafael Ramos','TESTERAFAEL2','Teste cambista'].sort()))throw Error('Os nomes das vendas não correspondem aos testes.');
   if(rows.some(x=>x.pix_repasse_id)||await db.collection('repassepixes').findOne({cambista_id:c._id,estado:'aberto'},{session}))throw Error('Há um Pix vinculado. Cancele e confirme o cancelamento antes de limpar.');
   const pendente=manual.filter(x=>x.status_repasse==='pendente').reduce((s,x)=>s+x.repasse_centavos,0);
   if(!Number.isSafeInteger(pendente)||c.pendente_repasse_centavos!==pendente)throw Error('Saldo de repasses divergente. Nenhuma alteração.');
   if(!process.argv.includes('--apply')){console.log('Conferência OK: três comissões de teste, R$ 151 em vendas. Use --apply para limpar.');return;}
   await archive.insertOne({chave:marker,cambista_id:c._id,executado_em:new Date(),comissoes:rows,cambista_anterior:c},{session});
   const changed=await db.collection('cambistas').updateOne({_id:c._id,pendente_repasse_centavos:pendente},{$set:{pendente_repasse_centavos:0}},{session});
   if(changed.matchedCount!==1)throw Error('O saldo mudou durante a limpeza.');
   const removed=await db.collection(collection).deleteMany({_id:{$in:rows.map(x=>x._id)},cambista_id:c._id},{session});
   if(removed.deletedCount!==3)throw Error('Os testes mudaram durante a limpeza.');
   console.log('Três comissões de teste arquivadas e removidas do saldo. Cartelas e vendas originais preservadas.');
  });}finally{await session.endSession();}
 }finally{await mongoose.disconnect();}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
