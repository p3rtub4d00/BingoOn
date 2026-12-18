const { createHash } = require('node:crypto');
const erro = (message, status=400) => Object.assign(new Error(message), { status });
function percentual(valor) {
    if (!['number','string'].includes(typeof valor) || String(valor).trim()==='') throw erro('Informe uma comissão entre 0 e 100%, com até duas casas decimais.');
    const n=Number(valor), bp=Math.round(n*100);
    if (!Number.isFinite(n)||n<0||n>100||Math.abs(n*100-bp)>0.000001) throw erro('Informe uma comissão entre 0 e 100%, com até duas casas decimais.');
    return bp;
}
function valores(totalCentavos, bp) {
    if (!Number.isSafeInteger(totalCentavos)||totalCentavos<0||!Number.isSafeInteger(bp)||bp<0||bp>10000) throw erro('Valores financeiros inválidos.');
    const comissao=Math.round(totalCentavos*bp/10000);
    return { comissao, repasse:totalCentavos-comissao };
}
function identificar(cambistaId, pedidoId) {
    if(typeof pedidoId!=='string'||! /^[a-f0-9-]{36}$/i.test(pedidoId)) throw erro('Atualize o painel para registrar a venda com identificação segura.');
    return createHash('sha256').update('venda-cambista:'+String(cambistaId)+':'+pedidoId).digest('hex').slice(0,24);
}
async function receberRepasse({ mongoose, Comissao, Cambista, id, usuario }) {
    if(typeof id!=='string'||! /^[a-f0-9]{24}$/i.test(id)) throw erro('Repasse inválido.');
    return mongoose.connection.transaction(async session=>{
        const conta=await Comissao.findById(id).session(session);
        if(!conta||conta.origem!=='manual') throw erro('Repasse manual não encontrado.',404);
        if(conta.status_repasse==='recebido')return {success:true,jaRecebido:true};
        if(conta.status_repasse!=='pendente')throw erro('Repasse não está pendente.',409);
        if(conta.pix_repasse_id)throw erro('Esta venda está em um Pix aberto. Cancele o Pix e confirme o cancelamento antes do acerto manual.',409);
        const centavos=conta.repasse_centavos;
        if(!Number.isSafeInteger(centavos)||centavos<=0)throw erro('Valor de repasse inválido.',409);
        const c=await Cambista.findOneAndUpdate({_id:conta.cambista_id,pendente_repasse_centavos:{$gte:centavos}},{$inc:{pendente_repasse_centavos:-centavos}},{new:true,session});
        if(!c)throw erro('Saldo de prestação de contas divergente. Nenhuma baixa realizada.',409);
        const alterado=await Comissao.updateOne({_id:id,origem:'manual',status_repasse:'pendente'},{$set:{status_repasse:'recebido',recebido_em:new Date(),recebido_por:usuario}},{session});
        if(alterado.modifiedCount!==1)throw erro('O repasse foi alterado. Atualize a página.',409);
        return {success:true,jaRecebido:false};
    },{readPreference:'primary',readConcern:{level:'snapshot'},writeConcern:{w:'majority'}});
}
module.exports={erro,percentual,valores,identificar,receberRepasse};
