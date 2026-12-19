'use strict';
// Ensaio unitário, exclusivamente com identificadores e compras fictícios.
// Não abre conexão, não consulta MongoDB, não chama Mercado Pago,
// não altera saldo, vendas ou cartelas e não é carregado pelo servidor.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {avaliarCompra}=require('../lib/indicacoes/regras');

const estadoHipotetico={operationAllowed:true,referralProduction:true,autorizacaoPromocaoConfirmada:true};
const indicador={id:'fixture-indicador',titularidadeConfirmada:true,maiorDeIdade:true,bloqueado:false};
const indicado={id:'fixture-comprador',indicadorId:indicador.id,titularidadeConfirmada:true,maiorDeIdade:true,bloqueado:false};
const base={tipoSorteio:'regular',status:'approved',pagamentoVerificado:true,pagamentoReal:true,contaId:indicado.id,pagamentoId:'fixture-pix-a',valorCentavos:500,quantidade:5,pagoEm:100};
const contexto={estado:estadoHipotetico,indicador,indicado,limite:5};

// Modelo do ensaio com histórico completo fictício, inclusive compras sem indicação.
// O booleano de primeira compra nunca é aceito do convidado.
function verificarHistorico({compra,historico,completo=true,vinculoConfirmado=true,ctx=contexto}){
 if(!completo||!vinculoConfirmado||!Number.isSafeInteger(compra?.pagoEm))return {elegivel:false,quantidade:0};
 const comprasAnteriores=historico.filter(x=>x.contaId===compra.contaId&&x.pagamentoId!==compra.pagamentoId&&x.tipoSorteio==='regular'&&['approved','refunded','charged_back'].includes(x.status)&&x.pagamentoVerificado===true&&x.pagamentoReal===true);
 // Confirmações de hora desconhecida ou indistinguível são conservadoramente negadas.
 const primeiraCompraRegular=!comprasAnteriores.some(x=>!Number.isSafeInteger(x.pagoEm)||x.pagoEm<=compra.pagoEm);
 return avaliarCompra({...ctx,compra,primeiraCompraRegular});
}

test('primeiro pagamento regular confirmado: decisão hipotética proporcional, nunca emite cartelas',()=>{
 const r=verificarHistorico({compra:base,historico:[]});
 assert.equal(r.elegivel,true);assert.equal(r.quantidade,5);
 assert.equal(verificarHistorico({compra:{...base,quantidade:9},historico:[]}).quantidade,5);
});
test('compra regular anterior mesmo sem indicação impede a segunda',()=>{
 const anterior={...base,pagamentoId:'fixture-antigo',pagoEm:50,indicacao:null};
 assert.equal(verificarHistorico({compra:base,historico:[anterior]}).elegivel,false);
});
test('sorteio especial nunca recebe bônus e não conta como primeira compra regular',()=>{
 const especial={...base,pagamentoId:'fixture-especial',pagoEm:50,tipoSorteio:'especial_agendado'};
 assert.equal(verificarHistorico({compra:especial,historico:[]}).elegivel,false);
 assert.equal(verificarHistorico({compra:base,historico:[especial]}).elegivel,true);
});
test('pagamentos pendentes, cancelados, estornados ou não verificados não são elegíveis',()=>{
 for(const alternativa of [{status:'pending'},{status:'cancelled'},{status:'refunded'},{pagamentoVerificado:false},{pagamentoReal:false}]){
  assert.equal(verificarHistorico({compra:{...base,...alternativa},historico:[]}).elegivel,false);
 }
 const anterior={...base,pagamentoId:'fixture-pendente',pagoEm:50,status:'pending'};
 assert.equal(verificarHistorico({compra:base,historico:[anterior]}).elegivel,true);
 // Um estorno anterior de compra confirmada continua como histórico no ensaio conservador.
 assert.equal(verificarHistorico({compra:base,historico:[{...anterior,status:'refunded'}]}).elegivel,false);
});
test('histórico incompleto, convite não confirmado e ordem temporal ambígua impedem decisão',()=>{
 assert.equal(verificarHistorico({compra:base,historico:[],completo:false}).elegivel,false);
 assert.equal(verificarHistorico({compra:base,historico:[],vinculoConfirmado:false}).elegivel,false);
 for(const pagoEm of [undefined,100]){
  const outro={...base,pagamentoId:'fixture-ambigua',pagoEm};
  assert.equal(verificarHistorico({compra:base,historico:[outro]}).elegivel,false);
 }
});
test('identidade declarada ou autorização de produção ausente bloqueiam, mesmo com compra confirmada',()=>{
 for(const ctx of [
  {...contexto,indicado:{...indicado,titularidadeConfirmada:false}},
  {...contexto,indicador:{...indicador,titularidadeConfirmada:false}},
  {...contexto,estado:{operationAllowed:true,referralSimulation:true}},
  {...contexto,estado:{...estadoHipotetico,autorizacaoPromocaoConfirmada:false}},
 ])assert.throws(()=>verificarHistorico({compra:base,historico:[],ctx}),{status:403});
});
test('notificações repetidas: ensaio em memória prova a regra esperada, não uma gravação em produção',()=>{
 const decisoes=new Set(),compradores=new Set();
 function registrar(compra,historico){
  const r=verificarHistorico({compra,historico});
  if(!r.elegivel||decisoes.has(r.pagamentoId)||compradores.has(r.indicadoId))return false;
  decisoes.add(r.pagamentoId);compradores.add(r.indicadoId);return true;
 }
 assert.equal(registrar(base,[]),true);
 for(let i=0;i<30;i++)assert.equal(registrar(base,[base]),false);
 const segunda={...base,pagamentoId:'fixture-pix-b',pagoEm:200};
 assert.equal(registrar(segunda,[base]),false);
 assert.equal(decisoes.size,1);assert.equal(compradores.size,1);
});
