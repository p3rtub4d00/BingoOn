// Uma nova sessão evita reutilizar cookies antigos após sair do painel.
function iniciarSessaoAdmin(req, res, usuario, versao = 'legado') {
    const falhar = error => {
        console.error('Falha ao iniciar sessão administrativa:', error.message);
        res.status(503).json({ success: false, message: 'Não foi possível iniciar sua sessão. Tente novamente.' });
    };
    req.session.regenerate(error => {
        if (error) return falhar(error);
        req.session.isAdmin = true;
        req.session.usuario = usuario;
        req.session.seguranca_versao = versao;
        req.session.save(error => {
            if (error) {
                delete req.session.isAdmin;
                delete req.session.usuario;
                delete req.session.seguranca_versao;
                return falhar(error);
            }
            res.json({ success: true });
        });
    });
}
module.exports = { iniciarSessaoAdmin };
