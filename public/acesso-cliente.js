(() => {
    function token() {
        let value = localStorage.getItem('pix_bingo_acesso_privado_v1');
        if (!/^[a-f0-9]{64}$/.test(value || '')) {
            value = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('');
            localStorage.setItem('pix_bingo_acesso_privado_v1', value);
        }
        return value;
    }
    const protegidos = new Set(['criarPagamento', 'criarPagamentoEspecial', 'checarMeuPagamento',
        'buscarCartelasPorTelefone', 'checarMeusPremios', 'buscarMinhasCartelas', 'registerPlayer']);
    window.bingoAcesso = { token, socket(socket) {
        const emit = socket.emit.bind(socket);
        socket.emit = (evento, dados, ...args) => emit(evento,
            protegidos.has(evento) ? { ...dados, acessoToken: token() } : dados, ...args);
        return socket;
    } };
})();
