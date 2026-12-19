const { createHash, randomUUID } = require('node:crypto');
function segredoSessao(valor) {
    if (typeof valor !== 'string' || valor.length < 32 || valor === 'segredo_padrao_troque_isso') {
        throw new Error('SESSION_SECRET deve estar configurado com uma chave privada forte.');
    }
    return valor;
}
function senhaTesteAutorizada(senha, permitirSenhaTeste) { return permitirSenhaTeste === true && senha === 'admin123'; }
function validarSenhaInicial(senha, permitirSenhaTeste) {
    if (senhaTesteAutorizada(senha, permitirSenhaTeste)) return;
    if (typeof senha !== 'string' || senha.length < 16 || !/[a-z]/.test(senha) || !/[A-Z]/.test(senha) || !/\d/.test(senha)) throw new Error('A senha de inicialização deve ser forte.');
}
async function prepararAdmin({ Admin, bcrypt, senhaInicial, permitirSenhaTeste = false }) {
    let admin = await Admin.findOne({ usuario: 'admin' });
    if (senhaInicial) {
        validarSenhaInicial(senhaInicial, permitirSenhaTeste);
        const fingerprint = createHash('sha256').update(senhaInicial).digest('hex');
        if (!admin || admin.seguranca_bootstrap_hash !== fingerprint) {
            const senha = await bcrypt.hash(senhaInicial, 12);
            if (!admin) admin = await Admin.create({ usuario: 'admin', senha, seguranca_bootstrap_hash: fingerprint, seguranca_versao: randomUUID() });
            else { admin.senha = senha; admin.seguranca_bootstrap_hash = fingerprint; admin.seguranca_versao = randomUUID(); await admin.save(); }
        }
    }
    if (!admin || typeof admin.senha !== 'string' || !admin.senha.startsWith('$2') ||
        (await bcrypt.compare('admin123', admin.senha) && !senhaTesteAutorizada(senhaInicial, permitirSenhaTeste))) {
        throw new Error('Administrador sem credenciais seguras. Configure ADMIN_BOOTSTRAP_PASSWORD para concluir a migração.');
    }
}
async function prepararCambista({ Cambista, bcrypt, usuario, senhaInicial, permitirSenhaTeste = false }) {
    if (!usuario && !senhaInicial) return;
    if (typeof usuario !== 'string' || !/^[a-zA-Z0-9_.-]{1,100}$/.test(usuario) || !senhaInicial) throw new Error('Credenciais iniciais do cambista incompletas.');
    validarSenhaInicial(senhaInicial, permitirSenhaTeste);
    const fingerprint = createHash('sha256').update(senhaInicial).digest('hex');
    let cambista = await Cambista.findOne({ usuario });
    if (!cambista) {
        const senha = await bcrypt.hash(senhaInicial, 12);
        await Cambista.create({ usuario, senha, saldo_creditos: 0, ativo: true, seguranca_bootstrap_hash: fingerprint });
    } else if (cambista.seguranca_bootstrap_hash !== fingerprint) {
        cambista.senha = await bcrypt.hash(senhaInicial, 12);
        cambista.seguranca_bootstrap_hash = fingerprint;
        cambista.ativo = true;
        await cambista.save();
    }
}
module.exports = { segredoSessao, prepararAdmin, prepararCambista };

