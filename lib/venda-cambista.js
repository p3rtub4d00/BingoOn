const { createHash } = require('node:crypto');
const {erro,valores,identificar}=require('./prestacao-cambista');
async function realizarVendaCambista({mongoose,Cambista,Venda,Comissao,quantidade,nome,telefone,precoCartela,cambistaId,obterRodada,gerarDadosCartela,pedidoId,comissaoBp}) {
    if(!Number.isSafeInteger(quantidade)||quantidade<1||quantidade>100)throw erro('Informe uma quantidade inteira de 1 a 100 cartelas.');
    if(typeof nome!=='string'||!nome.trim()||nome.trim().length>200)throw erro('Informe o nome do jogador (até 200 caracteres).');
    if(telefone!=null&&(typeof telefone!=='string'||telefone.length>30))throw erro('Telefone inválido.');
    const id=identificar(cambistaId,pedidoId);
    const pedidoHash=createHash('sha256').update(JSON.stringify({nome:nome.trim(),telefone:telefone||'',quantidade})).digest('hex');
    function resposta(venda,repetida=false) {
        if(venda.manual_pedido_hash!==pedidoHash)throw erro('Esta identificação pertence a outra venda. Confira o histórico.',409);
        return {vendaId:String(venda._id),cartelas:JSON.parse(venda.cartelas_json),comissao:venda.comissao_centavos/100,repasse:venda.repasse_centavos/100,jaRegistrada:repetida};
    }
    const existente=await Venda.findById(id);
    if(existente)return resposta(existente,true);
    const preco=Number(precoCartela), unit=Math.round(preco*100), total=unit*quantidade;
    if(!Number.isFinite(preco)||unit<=0||!Number.isSafeInteger(total)||total>100000000)throw erro('Preço inválido. Contate a administração.',503);
    const {comissao}=valores(total,comissaoBp);
    const repasse=total-comissao;
    try {
        return await mongoose.connection.transaction(async session=>{
            const repetida=await Venda.findById(id).session(session);
            if(repetida)return resposta(repetida,true);
            const rodada=obterRodada();if(rodada==null)throw erro('Sorteio Especial em andamento.');
            const c=await Cambista.findOneAndUpdate({_id:cambistaId,ativo:true,$expr:{$or:[{$eq:[{$ifNull:['$limite_repasse_centavos',0]},0]},{$lte:[{$add:[{$ifNull:['$pendente_repasse_centavos',0]},repasse]},'$limite_repasse_centavos']}] }},{$inc:{pendente_repasse_centavos:repasse}},{new:true,session});
            if(!c)throw erro('Cambista inativo ou limite de repasse atingido. Solicite o acerto à administração.');
            const cartelas=Array.from({length:quantidade},()=>gerarDadosCartela(rodada));
            const [venda]=await Venda.create([{_id:id,manual_pedido_hash:pedidoHash,sorteio_id:rodada,nome_jogador:nome.trim(),telefone:telefone||'',quantidade_cartelas:quantidade,valor_total:total/100,preco_unitario:unit/100,tipo_venda:'Cambista',tipo_sorteio:'regular',cambista_id:cambistaId,cartelas_json:JSON.stringify(cartelas),comissao_bp:comissaoBp,comissao_centavos:comissao,repasse_centavos:repasse,modelo_cambista:'prestacao_liquida_v3'}],{session});
            await Comissao.create([{_id:createHash('sha256').update('manual:comissao:'+id).digest('hex').slice(0,24),cambista_id:cambistaId,venda_id:venda._id,valor_venda:total/100,valor_comissao:comissao/100,comissao_bp:comissaoBp,origem:'manual',status_pagamento:'retida',modelo_repasse:'liquido_v3',repasse_centavos:repasse,status_repasse:repasse===0?'recebido':'pendente'}],{session});
            return resposta(venda);
        },{readPreference:'primary',readConcern:{level:'snapshot'},writeConcern:{w:'majority'}});
    }catch(e){
        if(e.code===11000){const venda=await Venda.findById(id);if(venda)return resposta(venda,true);}
        throw e;
    }
}
module.exports={realizarVendaCambista};
