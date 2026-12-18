const { createHash, timingSafeEqual } = require('node:crypto');
function hashAcesso(token) {
    return typeof token === 'string' && /^[a-f0-9]{64}$/i.test(token)
        ? createHash('sha256').update(token).digest('hex') : null;
}
function podeAcessarVenda(venda, token) {
    const hash = hashAcesso(token);
    return !!hash && !!venda && [venda.acesso_hash, ...(venda.acessos_hashes || [])].some(value =>
        typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) && timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(value, 'hex')));
}
function filtroAcesso(token) {
    const hash = hashAcesso(token);
    if (!hash) throw Object.assign(new Error('Acesso privado inválido. Atualize a página ou entre em contato com a administração.'), { status: 403 });
    return { $or: [{ acesso_hash: hash }, { acessos_hashes: hash }] };
}
function telefoneAcesso(valor) {
    let numero = typeof valor === 'string' ? valor.replace(/\D/g, '') : '';
    if (/^55\d{10,11}$/.test(numero)) numero = numero.slice(2);
    if (!/^\d{10,11}$/.test(numero)) throw Object.assign(new Error('Informe um telefone válido com DDD.'), { status: 400 });
    return numero;
}
function filtroTelefone(numero) {
    return new RegExp('^\\D*(?:5\\D*5\\D*)?' + telefoneAcesso(numero).split('').join('\\D*') + '\\D*$');
}
module.exports = { hashAcesso, podeAcessarVenda, filtroAcesso, telefoneAcesso, filtroTelefone };

async function vincularPresenciaisPorTelefone(Venda,telefone,token){
    const hash=hashAcesso(token);
    if(!hash)throw Object.assign(new Error('Atualize a página para consultar.'),{status:403});
    return Venda.updateMany({telefone:filtroTelefone(telefone),tipo_venda:{$in:['Manual','Cambista']},
        tipo_sorteio:'regular',acessos_hashes:{$ne:hash}},{$addToSet:{acessos_hashes:hash}});
}
module.exports.vincularPresenciaisPorTelefone=vincularPresenciaisPorTelefone;
