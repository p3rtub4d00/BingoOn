// Consulta somente entre servidores. A chave nunca é enviada ao navegador.
function criarLicencaMaster({ env = process.env, fetchImpl = globalThis.fetch, agora = Date.now,
    intervaloMs = 5000, toleranciaMs = 15 * 60000 } = {}) {
    const configurado = !!(env.BINGO_MASTER_URL && env.BINGO_MASTER_ID && env.BINGO_MASTER_KEY);
    const parcial = !!(env.BINGO_MASTER_URL || env.BINGO_MASTER_ID || env.BINGO_MASTER_KEY);
    let ultimoSucesso = 0, proximaConsulta = 0, pendente;
    let estado = { status: parcial ? 'unavailable' : 'standalone', dueDate: null, demoMode: false };
    let falha = false;
    function status() {
        let atual = estado.status;
        if (configurado && (falha || agora() >= proximaConsulta) &&
            (!ultimoSucesso || agora() - ultimoSucesso >= toleranciaMs)) atual = 'unavailable';
        // A tolerância cobre somente indisponibilidade de rede; nunca um bloqueio explícito.
        return { configured: configurado, status: atual, dueDate: estado.dueDate, demoMode: estado.demoMode === true,
            referralSimulation: configurado && atual === 'active' && !falha && estado.referralSimulation === true,
            lastCheckedAt: ultimoSucesso ? new Date(ultimoSucesso).toISOString() : null,
            operationAllowed: atual === 'active' || atual === 'standalone',
            salesAllowed: (atual === 'active' || atual === 'standalone') && estado.demoMode !== true };
    }
    async function consultar({ forcar = false } = {}) {
        if (!configurado) return status();
        if (pendente) return pendente;
        if (!forcar && agora() < proximaConsulta) return status();
        pendente = (async () => {
            try {
                const url = new URL(env.BINGO_MASTER_URL);
                if (url.protocol !== 'https:' || url.username || url.password) throw Error('URL inválida');
                const resposta = await fetchImpl(new URL('/api/license/check', url.origin), {
                    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: env.BINGO_MASTER_ID, key: env.BINGO_MASTER_KEY })
                });
                if (resposta.status === 401 || resposta.status === 403 || resposta.status === 404) {
                    estado = { status: 'invalid', dueDate: null, demoMode: false }; ultimoSucesso = agora(); falha = false;
                } else {
                    if (!resposta.ok) throw Error('Master indisponível');
                    const dados = await resposta.json();
                    if (dados.id !== env.BINGO_MASTER_ID || !['active','expired','suspended'].includes(dados.status) ||
                        !Number.isFinite(new Date(dados.dueDate).getTime())) throw Error('Resposta inválida');
                    estado = { status: dados.status, dueDate: dados.dueDate, demoMode: dados.demoMode === true, referralSimulation: dados.referralSimulation === true };
                    ultimoSucesso = agora(); falha = false;
                }
            } catch { falha = true; }
            finally { proximaConsulta = agora() + intervaloMs; pendente = undefined; }
            return status();
        })();
        return pendente;
    }
    async function exigirVendas() {
        const atual = await consultar({ forcar: true });
        if (!atual.salesAllowed) {
            const erro = new Error(atual.demoMode ? 'Modo demonstração: pagamentos reais e novas vendas estão desativados.' : 'Novas vendas temporariamente indisponíveis. Entre em contato com a administração.');
            erro.statusCode = 503; erro.code = atual.demoMode ? 'DEMO_MODE' : 'SALES_UNAVAILABLE'; throw erro;
        }
        return atual;
    }
    function protegerHttp(req, res, next) {
        exigirVendas().then(() => next()).catch(e => res.status(503).json({ success: false, message: e.message }));
    }
    async function renovar(email) {
        if(!configurado)throw new Error('Esta instalação não está conectada ao Master.');
        const url=new URL(env.BINGO_MASTER_URL);
        const r=await fetchImpl(new URL('/api/license/renew',url.origin),{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json'},body:JSON.stringify({id:env.BINGO_MASTER_ID,key:env.BINGO_MASTER_KEY,...(email?{email}:{})})});
        const data=await r.json();if(!r.ok)throw new Error(data.error||'Não foi possível emitir a renovação.');return data;
    }
    return { consultar, status, exigirVendas, protegerHttp, renovar };
}
module.exports = { criarLicencaMaster };
