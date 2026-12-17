# Limpeza do BingoOn

Ponto de restauração: `restauracao/antes-limpeza-arquivos`.

Removidos oito arquivos antigos sem uso na execução atual:

- `Rserver.js`: versão alternativa antiga; `npm start` executa `server.js`.
- `bingo_data.db`: banco SQLite antigo; o sistema atual utiliza MongoDB e não tem cliente SQLite.
- `manifest.json` da raiz: duplicata fora da pasta pública; o PWA utiliza `public/manifest.json`.
- `public/master/login.html`, `public/master/painel.html`, `public/master/painel.js`: painel local sem APIs correspondentes; os endereços HTML agora redirecionam para o Master conectado.
- `public/admin/anuncios.html`, `public/admin/anuncios.js`: interface antiga do locatário já bloqueada no servidor; a gestão é exclusiva do Master.

Preservados o MongoDB, sessões, compras, bots, sorteios, PWA e todos os recursos gráficos que podem ser referenciados por configurações armazenadas no banco. As APIs e páginas públicas de anúncios antigos permanecem para compatibilidade com campanhas e pagamentos anteriores. Nenhum dado de produção foi apagado.
