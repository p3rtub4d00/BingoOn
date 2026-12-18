const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { validarWebhookMP } = require('../lib/validar-webhook-mp');
function fixture() {
    const secret='segredo-somente-para-teste',id='123456',ts='1742505638683',requestId='request-local-123';
    const digest=createHmac('sha256',secret).update(`id:${id};request-id:${requestId};ts:${ts};`).digest('hex');
    return { secret, body:{data:{id},type:'payment'},req:{query:{'data.id':id},headers:{'x-request-id':requestId,'x-signature':`ts=${ts},v1=${digest}`}} };
}
test('assinatura oficial HMAC-SHA256 válida é aceita',()=>{const f=fixture();assert.equal(validarWebhookMP(f.req,f.body,f.secret),true);});
test('sem assinatura, partes ausentes ou hash adulterado são recusados',()=>{
    for(const signature of [undefined,'','ts=1742505638683','v1='+'a'.repeat(64),'ts=1742505638683,v1='+'a'.repeat(64),'ts=1,v1=xx']){
        const f=fixture();f.req.headers['x-signature']=signature;assert.equal(validarWebhookMP(f.req,f.body,f.secret),false);
    }
});
test('ID do corpo ou da URL adulterado, request-id modificado e segredo errado são recusados',()=>{
    for(const change of [f=>{f.body.data.id='outro';},f=>{f.req.query['data.id']='outro';},
        f=>{f.req.headers['x-request-id']='outro';},f=>{f.secret='errado';},f=>{delete f.req.query['data.id'];}]){
        const f=fixture();change(f);assert.equal(validarWebhookMP(f.req,f.body,f.secret),false);
    }
});
test('segredo ausente falha fechado sem processar pagamento',()=>{
    const f=fixture();assert.throws(()=>validarWebhookMP(f.req,f.body,undefined),{status:503});
});

test('rota recusa notificação sem assinatura antes de consultar Mercado Pago ou alterar banco',async()=>{
    const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
    const source=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
    const a=source.indexOf("app.post('/webhook-mercadopago'");const b=source.indexOf('\napp.use(express.json',a);
    let handler,status,calls=0;
    const scope={app:{post:(url,middleware,fn)=>{handler=fn;}},express:{raw:()=>()=>{}},
        validarWebhookMP,MERCADOPAGO_WEBHOOK_SECRET:'segredo-de-teste',console:{error(){}},
        Payment:class{get(){calls++;throw Error('não deve consultar');}}};
    vm.runInNewContext(source.slice(a,b),scope);
    await handler({body:Buffer.from(JSON.stringify({type:'payment',data:{id:'123'}})),headers:{},query:{'data.id':'123'}},
        {sendStatus:code=>{status=code;}});
    assert.equal(status,401);assert.equal(calls,0);
});

test('aplicações legada e OAuth preservam assinaturas próprias sem aceitar segredo desconhecido',()=>{const f=fixture();assert.equal(validarWebhookMP(f.req,f.body,['outra-aplicacao',f.secret]),true);assert.equal(validarWebhookMP(f.req,f.body,[f.secret,'outra-aplicacao']),true);assert.equal(validarWebhookMP(f.req,f.body,['errado','outro']),false);assert.throws(()=>validarWebhookMP(f.req,f.body,[]),{status:503});});

test('repasse só é encaminhado após validar assinatura e não libera cartelas ou anúncios',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8'),start=source.indexOf("app.post('/webhook-mercadopago'"),end=source.indexOf('\napp.use(express.json',start);
 let handler,calls=0,status;const id='ORD12345678901234567890123456',secret='segredo-teste',ts='1742505638683',requestId='repasse-local';
 const body={type:'order',data:{id,external_reference:'repasse_aaaaaaaaaaaaaaaaaaaaaaaa'}};
 const digest=createHmac('sha256',secret).update(`id:${id.toLowerCase()};request-id:${requestId};ts:${ts};`).digest('hex');
 const scope={app:{post:(url,middleware,fn)=>handler=fn},express:{raw:()=>()=>{}},validarWebhookMP,MERCADOPAGO_WEBHOOK_SECRET:secret,console:{error(){}},gestorRepassePix:{webhook:async(pid,hint)=>{calls++;assert.equal(pid,id);assert.equal(hint,body.data.external_reference);return true;}},PagamentoPendente:{findOne(){throw Error('não deve gerar venda de cartela');}},Advertisement:{findOne(){throw Error('não deve liberar anúncio');}}};
 vm.runInNewContext(source.slice(start,end),scope);
 const req={body:Buffer.from(JSON.stringify(body)),query:{'data.id':id},headers:{'x-request-id':requestId,'x-signature':`ts=${ts},v1=${digest}`}};
 await handler(req,{sendStatus:c=>status=c});assert.equal(status,200);assert.equal(calls,1);
 req.headers['x-signature']='ts=1,v1='+'a'.repeat(64);await handler(req,{sendStatus:c=>status=c});assert.equal(status,401);assert.equal(calls,1);
});
