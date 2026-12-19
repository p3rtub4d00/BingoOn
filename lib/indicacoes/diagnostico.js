'use strict';
// Diagnóstico administrativo fixo: não usa variáveis de ambiente, requisições,
// modelos reais, API de pagamento, saldo ou cartelas. Dados inteiramente fictícios.
const {criarRecebimento}=require('./convite-validacao');
const {avaliarCompra}=require('./regras');
const {confirmarVendaPix}=require('../confirmar-venda-pix');

async function diagnosticarIndicacoes(){
 const casos=[];
 async function verificar(nome,fn){
  try{casos.push({nome,ok:(await fn())===true});}catch{casos.push({nome,ok:false});}
 }
 const codigo='abcdefghijklmnopqrstuvwx',agora=()=>1700000000000;
 const recibos=criarRecebimento({segredo:'somente-fixture-sem-credencial-real-de-teste-001',agora});
 const token=recibos.emitir(codigo);
 const estado={operationAllowed:true,referralProduction:true,autorizacaoPromocaoConfirmada:true};
 const indicador={id:'indicador-ficticio',titularidadeConfirmada:true,maiorDeIdade:true,bloqueado:false};
 const indicado={id:'comprador-ficticio',indicadorId:indicador.id,titularidadeConfirmada:true,maiorDeIdade:true,bloqueado:false};
 const base={estado,indicador,indicado,primeiraCompraRegular:true,limite:5};
 const compra={pagamentoId:'pagamento-ficticio',tipoSorteio:'regular',status:'approved',pagamentoVerificado:true,pagamentoReal:true,contaId:indicado.id,valorCentavos:500,quantidade:5};
 const vendas=new Map();let pendente=true;
 const match=(doc,q)=>Object.entries(q).every(([k,v])=>doc[k]===v);
 const args={
  paymentId:'pagamento-ficticio',pendente:{_id:'pendencia-ficticia'},
  criarDadosVenda:async()=>({tipo_sorteio:'regular',valor_total:5}),
  Venda:{findOne:async q=>[...vendas.values()].find(d=>match(d,q))||null,create:async d=>{if(vendas.has(d._id))throw Object.assign(Error('duplicado'),{code:11000});vendas.set(d._id,d);return d;}},
  Comissao:{findOne:async()=>null,updateOne:async()=>{throw Error('não permitido');}},
  PagamentoPendente:{deleteOne:async()=>{pendente=false;}}
 };
 await verificar('Convite fictício reconhecido',()=>recibos.ler(token)===codigo);
 await verificar('Convite adulterado recusado',()=>recibos.ler(token.replace(codigo,'ABCDEFGHIJKLMNOPQRSTUVWX'))===null);
 await verificar('Confirmação regular fictícia reconhecida',async()=>{const v=await confirmarVendaPix(args);return v.tipo_sorteio==='regular'&&v.payment_id===compra.pagamentoId&&!pendente&&vendas.size===1&&avaliarCompra({...base,compra}).elegivel===true;});
 await verificar('Reenvio da confirmação não recria venda fictícia',async()=>{const antes=[...vendas.values()][0];if(!antes)return false;const v=await confirmarVendaPix({...args,criarDadosVenda:async()=>{throw Error('recriação');}});return v._id===antes._id&&vendas.size===1;});
 await verificar('Segunda compra regular recusada',()=>avaliarCompra({...base,compra,primeiraCompraRegular:false}).elegivel===false);
 await verificar('Pagamento pendente recusado',()=>avaliarCompra({...base,compra:{...compra,status:'pending'}}).elegivel===false);
 await verificar('Sorteio especial recusado',()=>avaliarCompra({...base,compra:{...compra,tipoSorteio:'especial_agendado'}}).elegivel===false);
 await verificar('Identidade não confirmada bloqueia bonificação',()=>{try{avaliarCompra({...base,compra,indicado:{...indicado,titularidadeConfirmada:false}});return false;}catch(e){return e.status===403;}});
 await verificar('Simulação não autoriza bonificações reais',()=>{try{avaliarCompra({...base,compra,estado:{operationAllowed:true,referralSimulation:true}});return false;}catch(e){return e.status===403;}});
 return {modo:'ficticio',total:casos.length,aprovados:casos.filter(c=>c.ok).length,casos,bonificacoesReaisLiberadas:false};
}
module.exports={diagnosticarIndicacoes};
