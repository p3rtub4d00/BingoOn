const { randomUUID } = require('node:crypto');
const { createPixClient, isOrder } = require('./mercadopago-pix');
const { erro } = require('./prestacao-cambista');
const { resumirSemanas, contasDaSemana, calcularAcerto } = require('./acerto-semanal');
const opcoesTransacao = { readPreference:'primary', readConcern:{level:'snapshot'}, writeConcern:{w:'majority'} };
const referencia = invoice => 'repasse_' + String(invoice._id);
const mesmoId = (a,b) => String(a) === String(b);
const centavos = value => {
    if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(String(value))) throw erro('Valor do Pix divergente.',409);
    const n=Math.round(Number(value)*100);
    if(!Number.isSafeInteger(n)||n<=0)throw erro('Valor do Pix divergente.',409);
    return n;
};
function criarModeloRepassePix(mongoose) {
    if(mongoose.models.RepassePix)return mongoose.models.RepassePix;
    const schema=new mongoose.Schema({
        cambista_id:{type:mongoose.Schema.Types.ObjectId,ref:'Cambista',required:true},
        comissoes:[{type:mongoose.Schema.Types.ObjectId,ref:'Comissao'}],
        valor_centavos:{type:Number,required:true},
        semana:String, modelo:String, repasse_bruto_centavos:Number, comissao_compensada_centavos:Number,
        mp_conta_id:{type:String,required:true}, recebedor_id:{type:String,required:true},
        corpo:mongoose.Schema.Types.Mixed, pedido_chave:String, emissao_iniciada_em:Date, emissao_rejeitada:Boolean,
        pagamento_id:String, estado:{type:String,default:'aberto'}, qr:String, qr_imagem:String, expira_em:Date,
        pago_em:Date, cancelado_em:Date, mp_status:String,
        openKey:String, lease:String, lease_ate:Date
    },{timestamps:true});
    schema.index({openKey:1},{unique:true,partialFilterExpression:{openKey:{$type:'string'}}});
    schema.index({pagamento_id:1},{unique:true,partialFilterExpression:{pagamento_id:{$type:'string'}}});
    schema.index({cambista_id:1,createdAt:-1});
    return mongoose.model('RepassePix',schema);
}
function conferirPagamento(p, invoice) {
    if(!isOrder(p.id)||(invoice.pagamento_id&&!mesmoId(p.id,invoice.pagamento_id))||
        p.external_reference!==referencia(invoice)||centavos(p.transaction_amount)!==invoice.valor_centavos||
        p.currency_id!=='BRL'||p.payment_method_id!=='pix'||p.live_mode!==true||p.recipient_verified!==true||
        !mesmoId(p.collector_id,invoice.recebedor_id))throw erro('O Pix não corresponde a este repasse. Nenhuma baixa foi realizada.',409);
}
function apresentar(invoice) {
    if(!invoice)return null;
    const vencido=invoice.expira_em&&new Date(invoice.expira_em)<=new Date();
    return {
        id:String(invoice._id),estado:invoice.estado,valor:invoice.valor_centavos/100,
        semana:invoice.semana||null,comissaoCompensada:(invoice.comissao_compensada_centavos||0)/100,
        quantidade:invoice.comissoes.length,comissaoIds:invoice.comissoes.map(String),
        pagamentoId:invoice.pagamento_id||null,pagoEm:invoice.pago_em||null,
        expiraEm:invoice.expira_em||null,vencido:Boolean(vencido),
        qr:invoice.estado==='aberto'&&!vencido?invoice.qr||'':'',
        qrImagem:invoice.estado==='aberto'&&!vencido?invoice.qr_imagem||'':'',
        email:invoice.corpo?.payer?.email||'',referencia:referencia(invoice)
    };
}
function criarGestorRepassePix({mongoose,Invoice,Comissao,Cambista,gestorMP,origin,env=process.env,fetchImpl=globalThis.fetch}) {
    let pronto;
    const preparar=()=>pronto||(pronto=Invoice.init().catch(e=>{pronto=null;throw e;}));
    async function cliente(invoice) {
        const context=invoice?await gestorMP.paraPagamento(invoice):await gestorMP.paraNovaCobranca();
        if(!context.contaId||context.contaId==='legacy'||!context.userId||context.live!==true)
            throw erro('Conecte uma conta Mercado Pago de produção no administrativo para receber os repasses.',409);
        if(invoice&&!mesmoId(context.userId,invoice.recebedor_id))throw erro('Conta do repasse divergente.',409);
        return {context,client:createPixClient({context,env,fetchImpl})};
    }
    async function adquirir(id) {
        const lease=randomUUID();
        const invoice=await Invoice.findOneAndUpdate({_id:id,estado:'aberto',$or:[{lease_ate:{$exists:false}},{lease_ate:{$lte:new Date()}}]},{$set:{lease,lease_ate:new Date(Date.now()+180000)}},{new:true});
        return invoice?{invoice,lease}:null;
    }
    async function liberar(id,lease) {
        await Invoice.updateOne({_id:id,lease},{$unset:{lease:1,lease_ate:1}});
    }
    async function vincular(invoice,payment) {
        conferirPagamento(payment,invoice);
        const qr=payment.point_of_interaction?.transaction_data||{};
        const fields={pagamento_id:String(payment.id),mp_status:payment.status};
        if(qr.qr_code)fields.qr=qr.qr_code;
        if(qr.qr_code_base64&&/^[A-Za-z0-9+/=]+$/.test(qr.qr_code_base64)&&qr.qr_code_base64.length<2000000)fields.qr_imagem=qr.qr_code_base64;
        if(payment.date_of_expiration&&Number.isFinite(new Date(payment.date_of_expiration).getTime()))fields.expira_em=new Date(payment.date_of_expiration);
        await Invoice.updateOne({_id:invoice._id,estado:'aberto',$or:[{pagamento_id:{$exists:false}},{pagamento_id:String(payment.id)}]},{$set:fields});
        return Invoice.findById(invoice._id);
    }
    async function liquidar(invoice,payment) {
        conferirPagamento(payment,invoice);
        if(payment.status!=='approved')throw erro('O pagamento do repasse ainda não foi confirmado.',409);
        return mongoose.connection.transaction(async session=>{
            const atual=await Invoice.findById(invoice._id).session(session);
            conferirPagamento(payment,atual);
            if(atual.estado==='pago')return atual;
            if(atual.estado!=='aberto')throw erro('Pagamento de cobrança encerrada exige conciliação pela administração.',409);
            const semanal=atual.modelo==='semanal_v1';
            const filtro={_id:{$in:atual.comissoes},cambista_id:atual.cambista_id,pix_repasse_id:String(atual._id),...(semanal?{}:{origem:'manual',status_repasse:'pendente'})};
            const contas=await Comissao.find(filtro).session(session);
            const soma=semanal?calcularAcerto(contas):{repasse:contas.reduce((s,c)=>s+c.repasse_centavos,0),comissao:0};
            if(contas.length!==atual.comissoes.length||soma.repasse-soma.comissao!==atual.valor_centavos||
                (semanal&&(soma.repasse!==atual.repasse_bruto_centavos||soma.comissao!==atual.comissao_compensada_centavos)))
                throw erro('Os repasses estão divergentes. Nenhuma baixa foi realizada.',409);
            const c=await Cambista.findOneAndUpdate({_id:atual.cambista_id,pendente_repasse_centavos:{$gte:soma.repasse}},{$inc:{pendente_repasse_centavos:-soma.repasse}},{session,new:true});
            if(!c)throw erro('Saldo de repasses divergente. Nenhuma baixa foi realizada.',409);
            const recebidoEm=new Date();
            if(semanal){
                for(const conta of contas){
                    const fields={recebido_pagamento_id:String(payment.id)};
                    if(conta.origem==='manual'&&conta.status_repasse==='pendente')Object.assign(fields,{status_repasse:'recebido',recebido_em:recebidoEm,recebido_por:'Acerto semanal Pix'});
                    if(conta.status_pagamento==='pendente')Object.assign(fields,{status_pagamento:'pago',pago_em:recebidoEm,pago_por:'Compensação no acerto semanal',lote_pagamento_id:String(atual._id)});
                    const baixa=await Comissao.updateOne({...filtro,_id:conta._id},{$set:fields},{session});
                    if(baixa.modifiedCount!==1)throw erro('O acerto mudou durante a confirmação.',409);
                }
            }else{
                const baixas=await Comissao.updateMany(filtro,{$set:{status_repasse:'recebido',recebido_em:recebidoEm,recebido_por:'Pix Mercado Pago',recebido_pagamento_id:String(payment.id)}},{session});
                if(baixas.modifiedCount!==atual.comissoes.length)throw erro('Os repasses foram alterados durante a confirmação.',409);
            }
            const resultado=await Invoice.updateOne({_id:atual._id,estado:'aberto'},{$set:{estado:'pago',pago_em:recebidoEm,pagamento_id:String(payment.id),mp_status:'approved'},$unset:{openKey:1}},{session});
            if(resultado.modifiedCount!==1)throw erro('A cobrança mudou durante a confirmação.',409);
            return Invoice.findById(atual._id).session(session);
        },opcoesTransacao);
    }
    async function encerrar(invoice) {
        return mongoose.connection.transaction(async session=>{
            const atual=await Invoice.findById(invoice._id).session(session);
            if(atual.estado!=='aberto')return atual;
            await Comissao.updateMany({_id:{$in:atual.comissoes},pix_repasse_id:String(atual._id)},{$unset:{pix_repasse_id:1}},{session});
            await Invoice.updateOne({_id:atual._id,estado:'aberto'},{$set:{estado:'cancelado',cancelado_em:new Date()},$unset:{openKey:1}},{session});
            return Invoice.findById(atual._id).session(session);
        },opcoesTransacao);
    }
    async function processar(invoice,payment) {
        invoice=await vincular(invoice,payment);
        if(payment.status==='approved')return liquidar(invoice,payment);
        if(payment.status==='cancelled')return encerrar(invoice);
        return invoice;
    }
    async function recuperar(invoice,client) {
        if(invoice.pagamento_id)return client.get({id:invoice.pagamento_id});
        if(!invoice.emissao_iniciada_em)return null;
        return client.findByReference({reference:referencia(invoice),from:new Date(new Date(invoice.emissao_iniciada_em).getTime()-60000)});
    }
    async function emitir(invoice,client) {
        let payment=await recuperar(invoice,client);
        if(payment)return processar(invoice,payment);
        const inicio=invoice.emissao_iniciada_em||new Date();
        const marcada=await Invoice.updateOne({_id:invoice._id,estado:'aberto'},{$set:{emissao_iniciada_em:inicio,expira_em:invoice.expira_em||new Date(Date.now()+30*60000)}});
        if(marcada.matchedCount!==1)return Invoice.findById(invoice._id);
        invoice.emissao_iniciada_em=inicio;
        try {
            payment=await client.create({body:invoice.corpo,idempotencyKey:invoice.pedido_chave});
        }catch(e){
            if(e.mpHttpStatus===400)await Invoice.updateOne({_id:invoice._id,estado:'aberto'},{$set:{emissao_rejeitada:true}});
            // The ID may be available even if the asynchronous QR was not ready.
            if(e.orderId)payment=await client.get({id:e.orderId});
            else {
                payment=await client.findByReference({reference:referencia(invoice),from:new Date(new Date(invoice.emissao_iniciada_em||Date.now()).getTime()-60000)});
                if(!payment)throw e;
            }
        }
        invoice=await processar(invoice,payment);
        // Never approve from a create response; consult the persisted order again.
        if(invoice.estado==='aberto'&&invoice.pagamento_id)invoice=await processar(invoice,await client.get({id:invoice.pagamento_id}));
        return invoice;
    }
    async function reservar(cambistaId,ids,email,semana) {
        if(env.MERCADOPAGO_API!=='orders')throw erro('O pagamento de repasses exige a integração Pix Orders configurada.',503);
        const {context}=await cliente();
        const id=new mongoose.Types.ObjectId();
        return mongoose.connection.transaction(async session=>{
            const contas=semana?contasDaSemana(await Comissao.find({cambista_id:cambistaId}).session(session),semana):await Comissao.find({_id:{$in:ids},cambista_id:cambistaId,origem:'manual',status_repasse:'pendente',pix_repasse_id:{$exists:false}}).session(session);
            if(semana)ids=contas.map(c=>c._id);
            if(!ids.length||contas.length!==ids.length||contas.some(c=>c.pix_repasse_id))throw erro('O acerto está vazio ou já possui Pix aberto.',409);
            const filtro={_id:{$in:ids},cambista_id:cambistaId,pix_repasse_id:{$exists:false}};
            const soma=semana?calcularAcerto(contas):{repasse:contas.reduce((s,c)=>s+c.repasse_centavos,0),comissao:0};
            const total=soma.repasse-soma.comissao;
            if(total<=0)throw erro(total<0?'A administração tem um saldo a pagar neste acerto. Não há Pix de repasse.':'O acerto tem saldo zero e deve ser confirmado pela administração.',409);
            if((!semana&&contas.some(c=>!Number.isSafeInteger(c.repasse_centavos)||c.repasse_centavos<=0))||!Number.isSafeInteger(total)||total<=0||total>100000000)throw erro('Valor de repasse inválido.',409);
            // Also serialize against manual receipts and account deactivation.
            const cambista=await Cambista.findOneAndUpdate({_id:cambistaId,ativo:true,pendente_repasse_centavos:{$gte:soma.repasse}},{$inc:{revisao_repasse_pix:1}},{session,new:true});
            if(!cambista)throw erro('Cambista inativo ou saldo de repasses divergente.',409);
            const [invoice]=await Invoice.create([{_id:id,cambista_id:cambistaId,comissoes:ids,valor_centavos:total,...(semana?{semana,modelo:'semanal_v1',repasse_bruto_centavos:soma.repasse,comissao_compensada_centavos:soma.comissao}:{}),mp_conta_id:context.contaId,recebedor_id:context.userId,openKey:String(cambistaId),pedido_chave:randomUUID(),estado:'aberto',corpo:{transaction_amount:total/100,description:semana?'Acerto semanal do cambista '+semana:'Repasse de vendas presenciais do cambista',external_reference:'repasse_'+String(id),payment_method_id:'pix',expiration_time:'PT30M',payer:{email},notification_url:origin+'/webhook-mercadopago'}}],{session});
            const locks=await Comissao.updateMany(filtro,{$set:{pix_repasse_id:String(id)}},{session});
            if(locks.modifiedCount!==ids.length)throw erro('Uma venda foi alterada durante a emissão. Atualize o histórico.',409);
            return invoice;
        },opcoesTransacao);
    }
    async function gerar(cambistaId,ids,email,semana) {
        await preparar();
        if(semana&&!/^\d{4}-\d{2}-\d{2}$/.test(semana))throw erro('Semana inválida.');
        if(!semana&&(!Array.isArray(ids)||ids.length<1||ids.length>100||ids.some(id=>typeof id!=='string'||! /^[a-f0-9]{24}$/i.test(id))||new Set(ids).size!==ids.length))throw erro('Selecione de 1 a 100 vendas manuais pendentes.');
        if(typeof email!=='string'||email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw erro('Informe seu e-mail para gerar o Pix.');
        ids=semana?[]:[...ids].sort();email=email.trim();
        let invoice=await Invoice.findOne({openKey:String(cambistaId)});
        if(!invoice){try{invoice=await reservar(cambistaId,ids,email,semana);}catch(e){if(e.code!==11000)throw e;invoice=await Invoice.findOne({openKey:String(cambistaId)});if(!invoice)throw e;}}
        if(semana?invoice.semana!==semana:JSON.stringify(invoice.comissoes.map(String).sort())!==JSON.stringify(ids))throw erro('Já existe um Pix para outras vendas. Atualize ou cancele essa cobrança antes de emitir outra.',409);
        const lock=await adquirir(invoice._id);
        if(!lock)throw erro('Este Pix está sendo processado. Aguarde e atualize a cobrança.',409);
        try {const {client}=await cliente(lock.invoice);return apresentar(await emitir(lock.invoice,client));}
        finally {await liberar(invoice._id,lock.lease);}
    }
    async function consultar(cambistaId,id) {
        await preparar();
        if(id&&(typeof id!=='string'||! /^[a-f0-9]{24}$/i.test(id)))throw erro('Cobrança inválida.');
        let invoice=id?await Invoice.findOne({_id:id,cambista_id:cambistaId}):await Invoice.findOne({cambista_id:cambistaId}).sort({createdAt:-1});
        if(!invoice){if(id)throw erro('Cobrança não encontrada.',404);return null;}
        if(invoice.estado!=='aberto')return apresentar(invoice);
        const lock=await adquirir(invoice._id);
        if(!lock)return apresentar(invoice);
        try {
            const {client}=await cliente(lock.invoice);
            const payment=await recuperar(lock.invoice,client);
            if(payment)invoice=await processar(lock.invoice,payment);
            return apresentar(invoice);
        }finally{await liberar(invoice._id,lock.lease);}
    }
    async function cancelar(cambistaId,id) {
        await preparar();
        if(typeof id!=='string'||! /^[a-f0-9]{24}$/i.test(id))throw erro('Cobrança inválida.');
        const invoice=await Invoice.findOne({_id:id,...(cambistaId?{cambista_id:cambistaId}:{})});
        if(!invoice)throw erro('Cobrança não encontrada.',404);
        if(invoice.estado!=='aberto')return apresentar(invoice);
        const lock=await adquirir(id);if(!lock)throw erro('A emissão está em andamento. Aguarde e tente novamente.',409);
        try {
            const {client}=await cliente(lock.invoice);let atual=lock.invoice;
            if(!atual.emissao_iniciada_em)return apresentar(await encerrar(atual));
            let payment=await recuperar(atual,client);
            if(!payment&&atual.emissao_rejeitada)return apresentar(await encerrar(atual));
            if(!payment){atual=await emitir(atual,client);if(atual.estado!=='aberto')return apresentar(atual);}
            else atual=await processar(atual,payment);
            if(atual.estado!=='aberto')return apresentar(atual);
            payment=await client.cancel({id:atual.pagamento_id,reference:referencia(atual),amountCents:atual.valor_centavos});
            return apresentar(await processar(atual,payment));
        }finally{await liberar(id,lock.lease);}
    }
    async function webhook(id,hint) {
        if(!isOrder(id))return false;
        let invoice=await Invoice.findOne({pagamento_id:String(id)});
        if(!invoice&&typeof hint==='string'&&/^repasse_[a-f0-9]{24}$/i.test(hint))invoice=await Invoice.findById(hint.slice(8));
        if(!invoice)return false;
        const {client}=await cliente(invoice);
        await processar(invoice,await client.get({id}));
        return true;
    }
    async function conciliarPendentes() {
        const abertas=await Invoice.find({estado:'aberto'}).sort({updatedAt:1}).limit(20);
        for(const invoice of abertas) {
            try { await consultar(invoice.cambista_id,String(invoice._id)); }
            catch(e) { console.error('Repasse Pix aguardando conciliação:',String(invoice._id),e.status||503); }
        }
    }
    return {gerar,consultar,cancelar,webhook,conciliarPendentes,
        semanas:async cambistaId=>resumirSemanas(await Comissao.find({cambista_id:cambistaId}))};
}
module.exports={criarModeloRepassePix,criarGestorRepassePix,conferirPagamento,apresentar};
