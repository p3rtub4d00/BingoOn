'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {avaliarCompra,avaliarResgate,exigirOperacao}=require('../lib/indicacoes/regras');
const estado={operationAllowed:true,referralProduction:true,autorizacaoPromocaoConfirmada:true};
const indicador={id:'a',titularidadeConfirmada:true,maiorDeIdade:true,bloqueado:false,saldo:10};
const indicado={id:'b',indicadorId:'a',titularidadeConfirmada:true,maiorDeIdade:true,bloqueado:false};
const compra={tipoSorteio:'regular',status:'approved',pagamentoVerificado:true,pagamentoReal:true,contaId:'b',pagamentoId:'unidade-01',valorCentavos:500,quantidade:10};
const base={estado,indicador,indicado,compra,primeiraCompraRegular:true,limite:6};
test('simulação, licenciamento inativo e autorização não confirmada são insuficientes',()=>{
 for(const e of [{operationAllowed:true,referralSimulation:true},{...estado,operationAllowed:false},{...estado,autorizacaoPromocaoConfirmada:false}])assert.throws(()=>exigirOperacao(e),{status:403});
 assert.doesNotThrow(()=>exigirOperacao(estado));
});
test('somente primeira compra regular real, aprovada, com limite e titularidade',()=>{
 assert.equal(avaliarCompra(base).quantidade,6);
 for(const c of [{tipoSorteio:'especial'},{tipoSorteio:'especial_agendado'},{status:'pending'},{pagamentoReal:false},{pagamentoVerificado:false},{valorCentavos:0},{contaId:'x'}])assert.equal(avaliarCompra({...base,compra:{...compra,...c}}).elegivel,false);
 assert.equal(avaliarCompra({...base,primeiraCompraRegular:false}).elegivel,false);
 assert.throws(()=>avaliarCompra({...base,indicado:{...indicado,id:'a'}}),{status:409});
 assert.throws(()=>avaliarCompra({...base,indicado:{...indicado,titularidadeConfirmada:false}}),{status:403});
});
test('resgate parcial conserva o saldo e bloqueia especial, rodada fechada ou excesso',()=>{
 const pedido={estado,conta:indicador,rodada:{tipo:'regular',id:101,abertaParaResgate:true},quantidade:5};
 assert.deepEqual(avaliarResgate(pedido),{contaId:'a',rodadaId:101,tipoSorteio:'regular',quantidade:5,saldoApos:5});
 assert.equal(avaliarResgate({...pedido,conta:{...indicador,saldo:5},rodada:{...pedido.rodada,id:102}}).saldoApos,0);
 for(const r of [{tipo:'especial'},{tipo:'especial_agendado'},{abertaParaResgate:false},{id:0}])assert.throws(()=>avaliarResgate({...pedido,rodada:{...pedido.rodada,...r}}),{status:409});
 assert.throws(()=>avaliarResgate({...pedido,quantidade:11}),{status:409});
 assert.throws(()=>avaliarResgate({...pedido,quantidade:0}),{status:400});
 assert.throws(()=>avaliarResgate({...pedido,quantidade:2.5}),{status:400});
 assert.throws(()=>avaliarResgate({...pedido,conta:{...indicador,titularidadeConfirmada:false}}),{status:403});
});
