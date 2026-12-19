'use strict';
const {createHmac,timingSafeEqual}=require('node:crypto');
const COOKIE='bo_convite_validacao_v1';
const DURACAO=24*60*60*1000;
const OPCOES_COOKIE=Object.freeze({httpOnly:true,secure:true,sameSite:'strict',path:'/indicacoes'});
const codigoValido=c=>typeof c==='string'&&/^[A-Za-z0-9_-]{24}$/.test(c);
function criarRecebimento({segredo,agora=Date.now}){
 if(typeof segredo!=='string'||segredo.length<32)throw Error('Chave indisponível.');
 const chave=createHmac('sha256',segredo).update('BingoOn/convite-validacao/v1').digest();
 const assinar=payload=>createHmac('sha256',chave).update(payload).digest('base64url');
 function emitir(codigo){
  if(!codigoValido(codigo))throw Object.assign(Error('Link inválido.'),{status:404});
  const expira=agora()+DURACAO;
  const payload=codigo+'.'+expira;
  return payload+'.'+assinar(payload);
 }
 function ler(token){
  if(typeof token!=='string'||!/^[-_A-Za-z0-9]{24}\.\d{13}\.([-_A-Za-z0-9]{43})$/.test(token))return null;
  const [codigo,expira,assinatura]=token.split('.');
  const instante=Number(expira),atual=agora();
  if(!codigoValido(codigo)||!Number.isSafeInteger(instante)||instante<=atual||instante>atual+DURACAO)return null;
  const esperado=assinar(codigo+'.'+expira);
  if(!timingSafeEqual(Buffer.from(assinatura),Buffer.from(esperado)))return null;
  return codigo;
 }
 return {emitir,ler};
}
function lerCookieConvite(req){
 const itens=String(req.headers?.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));
 return itens.length===1?itens[0].slice(COOKIE.length+1):'';
}
module.exports={criarRecebimento,lerCookieConvite,COOKIE,DURACAO,OPCOES_COOKIE};
