'use strict';
// Regras de elegibilidade. Este módulo não concede cartelas nem modifica vendas.
// Os registros de compra, rodada, identidade e autorização devem vir do servidor.
const MAX=1000;
function falha(status,message){return Object.assign(new Error(message),{status});}
function quantidade(valor,nome='Quantidade'){
 if(!Number.isSafeInteger(valor)||valor<1||valor>MAX)throw falha(400,nome+' inválida.');
 return valor;
}
function saldoInteiro(valor){
 if(!Number.isSafeInteger(valor)||valor<0)throw falha(409,'Saldo inconsistente.');
 return valor;
}
function exigirOperacao(estado){
 // O antigo sinalizador referralSimulation não habilita operações reais.
 if(estado?.operationAllowed!==true||estado?.referralProduction!==true||estado?.autorizacaoPromocaoConfirmada!==true)throw falha(403,'Programa de indicações indisponível.');
}
function exigirTitular(conta){
 if(!conta||typeof conta.id!=='string'||!conta.id||conta.titularidadeConfirmada!==true||conta.maiorDeIdade!==true||conta.bloqueado!==false)throw falha(403,'Conta não elegível.');
}
function avaliarCompra({estado,indicador,indicado,compra,primeiraCompraRegular,limite}={}){
 exigirOperacao(estado);
 exigirTitular(indicador);exigirTitular(indicado);
 const teto=quantidade(limite,'Limite');
 if(indicado.id===indicador.id||indicado.indicadorId!==indicador.id)throw falha(409,'Indicação inválida.');
 // Deve ser uma compra real, confirmada de forma confiável, e a consulta histórica
 // da primeira compra deve incluir as vendas anteriores, não só as bonificações.
 if(compra?.tipoSorteio!=='regular'||compra?.status!=='approved'||compra?.pagamentoVerificado!==true||compra?.pagamentoReal!==true||compra?.contaId!==indicado.id||typeof compra?.pagamentoId!=='string'||!compra.pagamentoId||!Number.isSafeInteger(compra?.valorCentavos)||compra.valorCentavos<=0||primeiraCompraRegular!==true)return {elegivel:false,quantidade:0};
 const n=quantidade(compra.quantidade);
 return {elegivel:true,quantidade:Math.min(n,teto),pagamentoId:compra.pagamentoId,indicadorId:indicador.id,indicadoId:indicado.id};
}
function avaliarResgate({estado,conta,rodada,quantidade:pedida}={}){
 exigirOperacao(estado);exigirTitular(conta);
 if(rodada?.tipo!=='regular'||rodada?.abertaParaResgate!==true||!Number.isSafeInteger(rodada?.id)||rodada.id<=0)throw falha(409,'Escolha uma rodada regular disponível.');
 const n=quantidade(pedida),saldo=saldoInteiro(conta.saldo);
 if(n>saldo)throw falha(409,'Saldo insuficiente.');
 // A efetivação deve ser transacional, com rechecagem de saldo e rodada.
 return {contaId:conta.id,rodadaId:rodada.id,tipoSorteio:'regular',quantidade:n,saldoApos:saldo-n};
}
module.exports={avaliarCompra,avaliarResgate,exigirOperacao,exigirTitular};
