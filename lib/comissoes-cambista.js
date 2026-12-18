const {createHash}=require('node:crypto');
const {erro}=require('./prestacao-cambista');
const transacao={readPreference:'primary',readConcern:{level:'snapshot'},writeConcern:{w:'majority'}};
function dinheiroCentavos(v){
    const n=Number(v),c=Math.round(n*100);
    if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(c)||Math.abs(n*100-c)>0.000001)throw erro('Valor de comissão inválido. Nenhum pagamento registrado.',409);
    return c;
}
function criarModeloPagamentoComissoes(mongoose){
    return mongoose.models.PagamentoComissoesCambista||mongoose.model('PagamentoComissoesCambista',new mongoose.Schema({
        cambista_id:{type:mongoose.Schema.Types.ObjectId,ref:'Cambista',required:true},
        comissoes:[{type:mongoose.Schema.Types.ObjectId,ref:'Comissao'}],
        valor_centavos:Number,pago_em:Date,pago_por:String
    },{timestamps:true}));
}
async function pagarComissoesEmLote({mongoose,Comissao,Lote,cambistaId,pedidoId,valorCentavos,comissaoIds,usuario}){
    if(typeof cambistaId!=='string'||! /^[a-f0-9]{24}$/i.test(cambistaId)||typeof pedidoId!=='string'||! /^[a-f0-9-]{36}$/i.test(pedidoId)||!Number.isSafeInteger(valorCentavos)||valorCentavos<0)throw erro('Dados do pagamento inválidos. Atualize o painel.');
    if(!Array.isArray(comissaoIds)||!comissaoIds.length||comissaoIds.length>10000||comissaoIds.some(id=>typeof id!=='string'||! /^[a-f0-9]{24}$/i.test(id))||new Set(comissaoIds).size!==comissaoIds.length)throw erro('Atualize a lista de comissões para confirmar este pagamento.');
    comissaoIds=[...comissaoIds].sort();
    const id=createHash('sha256').update('comissoes:'+cambistaId+':'+pedidoId).digest('hex').slice(0,24);
    function apresentar(lote,repetido){
        if(String(lote.cambista_id)!==cambistaId||lote.valor_centavos!==valorCentavos||JSON.stringify(lote.comissoes.map(String).sort())!==JSON.stringify(comissaoIds))throw erro('O pedido de pagamento foi alterado. Confira o histórico.',409);
        return {success:true,jaPago:repetido,id:String(lote._id),valor:lote.valor_centavos/100,quantidade:lote.comissoes.length};
    }
    const anterior=await Lote.findById(id);if(anterior)return apresentar(anterior,true);
    try{
        return await mongoose.connection.transaction(async session=>{
            const repetido=await Lote.findById(id).session(session);if(repetido)return apresentar(repetido,true);
            const contas=await Comissao.find({_id:{$in:comissaoIds},cambista_id:cambistaId,status_pagamento:'pendente'}).session(session);
            if(contas.some(c=>c.pix_repasse_id))throw erro('Há comissões reservadas em um Pix de acerto. Cancele a cobrança antes do pagamento manual.',409);
            if(contas.length!==comissaoIds.length)throw erro('As comissões selecionadas já foram pagas ou foram alteradas. Atualize o resumo.',409);
            const total=contas.reduce((s,c)=>s+dinheiroCentavos(c.valor_comissao),0);
            if(!Number.isSafeInteger(total)||total!==valorCentavos)throw erro('O total de comissões mudou. Atualize e confira o valor antes de confirmar o pagamento.',409);
            const ids=contas.map(c=>c._id),pagoEm=new Date();
            const [lote]=await Lote.create([{_id:id,cambista_id:cambistaId,comissoes:ids,valor_centavos:total,pago_em:pagoEm,pago_por:usuario}],{session});
            const atualizadas=await Comissao.updateMany({_id:{$in:ids},cambista_id:cambistaId,status_pagamento:'pendente',pix_repasse_id:{$exists:false}},{$set:{status_pagamento:'pago',pago_em:pagoEm,pago_por:usuario,lote_pagamento_id:id}},{session});
            if(atualizadas.modifiedCount!==ids.length)throw erro('As comissões foram alteradas durante o pagamento. Atualize o painel.',409);
            return apresentar(lote,false);
        },transacao);
    }catch(e){if(e.code===11000){const lote=await Lote.findById(id);if(lote)return apresentar(lote,true);}throw e;}
}
// Only unresolved net remittances are converted. Settled retained commissions stay settled.
async function migrarRepassesParaBruto({mongoose,Comissao,Cambista}){
    while(true){
        const lote=await Comissao.find({origem:'manual',status_repasse:'pendente',status_pagamento:'retida',pix_repasse_id:{$exists:false}}).sort({_id:1}).limit(500);
        if(!lote.length)return;
        const donos=[...new Set(lote.map(c=>String(c.cambista_id)))];
        for(const dono of donos){
            await mongoose.connection.transaction(async session=>{
                const contas=await Comissao.find({_id:{$in:lote.filter(c=>String(c.cambista_id)===dono).map(c=>c._id)},origem:'manual',status_repasse:'pendente',status_pagamento:'retida',pix_repasse_id:{$exists:false}}).session(session);
                if(!contas.length)return;
                let adicional=0,anterior=0;
                for(const c of contas){
                    const comissao=dinheiroCentavos(c.valor_comissao),bruto=dinheiroCentavos(c.valor_venda);
                    if(!Number.isSafeInteger(c.repasse_centavos)||c.repasse_centavos+comissao!==bruto)throw erro('Repasse antigo divergente. A conversão exige conferência administrativa.',409);
                    adicional+=comissao;anterior+=c.repasse_centavos;
                }
                if(!Number.isSafeInteger(adicional)||!Number.isSafeInteger(anterior))throw erro('Total de repasses antigos inválido. A conversão exige conferência.',409);
                const cambista=await Cambista.findOneAndUpdate({_id:dono,pendente_repasse_centavos:{$gte:anterior}},{$inc:{pendente_repasse_centavos:adicional}},{new:true,session});
                if(!cambista)throw erro('Saldo antigo divergente. A conversão exige conferência administrativa.',409);
                for(const c of contas){
                    const u=await Comissao.updateOne({_id:c._id,status_pagamento:'retida',status_repasse:'pendente',pix_repasse_id:{$exists:false}},{$set:{status_pagamento:'pendente',repasse_anterior_centavos:c.repasse_centavos,ajuste_repasse_centavos:dinheiroCentavos(c.valor_comissao),repasse_centavos:dinheiroCentavos(c.valor_venda),modelo_repasse:'bruto_v2',migrado_em:new Date()}},{session});
                    if(u.modifiedCount!==1)throw erro('Um acerto mudou durante a conversão. Tente novamente.',409);
                }
            },transacao);
        }
    }
}
module.exports={criarModeloPagamentoComissoes,pagarComissoesEmLote,migrarRepassesParaBruto,dinheiroCentavos};

// Undo only unpaid gross remittances: the seller retains this commission in cash.
// Existing Pix invoices keep their immutable amounts and must settle/cancel first.
async function migrarRepassesParaLiquido({mongoose,Comissao,Cambista,Venda}){
    while(true){
        const lote=await Comissao.find({origem:'manual',modelo_repasse:'bruto_v2',status_repasse:'pendente',status_pagamento:'pendente',pix_repasse_id:{$exists:false}}).sort({_id:1}).limit(500);
        if(!lote.length)return;
        for(const conta of lote){
            await mongoose.connection.transaction(async session=>{
                const c=await Comissao.findOne({_id:conta._id,origem:'manual',modelo_repasse:'bruto_v2',status_repasse:'pendente',status_pagamento:'pendente',pix_repasse_id:{$exists:false}}).session(session);
                if(!c)return;
                const bruto=dinheiroCentavos(c.valor_venda),comissao=dinheiroCentavos(c.valor_comissao),liquido=bruto-comissao;
                if(c.repasse_centavos!==bruto||liquido<0)throw erro('Repasse manual divergente. Solicite conferência administrativa.',409);
                const dono=await Cambista.findOneAndUpdate({_id:c.cambista_id,pendente_repasse_centavos:{$gte:bruto}},{$inc:{pendente_repasse_centavos:-comissao}},{session,new:true});
                if(!dono)throw erro('Saldo de repasses divergente. Nenhuma conversão realizada.',409);
                const u=await Comissao.updateOne({_id:c._id,modelo_repasse:'bruto_v2',status_pagamento:'pendente',status_repasse:'pendente',pix_repasse_id:{$exists:false}},{$set:{status_pagamento:'retida',modelo_repasse:'liquido_v3',repasse_bruto_centavos:bruto,repasse_centavos:liquido,status_repasse:liquido===0?'recebido':'pendente',migrado_em:new Date()}},{session});
                if(u.modifiedCount!==1)throw erro('O repasse mudou durante a conversão.',409);
                if(Venda)await Venda.updateOne({_id:c.venda_id,modelo_cambista:'prestacao_bruta_v2'},{$set:{repasse_centavos:liquido,modelo_cambista:'prestacao_liquida_v3'}},{session});
            },transacao);
        }
    }
}
module.exports.migrarRepassesParaLiquido=migrarRepassesParaLiquido;
