# Indicações — demonstração isolada
Esta aplicação executa exclusivamente contas, compras e bonificações fictícias, em memória. Reiniciar apaga os dados. Não é parte do serviço de produção, não acessa MongoDB ou Pix e não emite cartelas válidas.
 
`node --test sandbox/indicacoes/server.test.cjs`
 
`node sandbox/indicacoes/server.cjs /caminho/Bingomaster/sandbox/indicacoes/index.html`
 
O servidor escuta apenas em 127.0.0.1:8787. Para acesso remoto, use túnel SSH local para essa porta; não exponha a demonstração na internet. A chave temporária do painel Master é impressa no terminal. Faça duas sessões separadas do navegador para testar compartilhamento, confirmação fictícia e atualização de saldo. No Master, ajuste o limite e desligue a campanha. A regra proposta considera somente a primeira compra regular confirmada por conta fictícia indicada; cada confirmação gera no máximo o limite configurado. As contas são fictícias, portanto não há validação de identidade real. Não há persistência nem integração com os painéis de produção.

## Teste pelo domínio do BingoOn
Quando esta versão estiver implantada, entre no painel administrativo normal e abra **Indicações (teste)**. A página protegida oferece um link privado para iniciar a simulação. Abra esse link em outro navegador ou aparelho e compartilhe o link de indicação gerado. A simulação não usa os cadastros reais, não emite cartelas válidas e não chama o Pix. A área do administrador usa a sessão existente; os participantes precisam do link privado. Reiniciar o processo descarta todos os dados da simulação e os links antigos.

No link privado do domínio normal, são aceitos CPF com dígitos verificadores válidos e celular brasileiro em formato DDD + 9 dígitos, além do par fictício de teste. Não há verificação de titularidade, consulta externa ou SMS. Os identificadores são indexados somente por HMAC com segredo aleatório em memória e descartados no reinício. Use apenas seus próprios dados. Compras, bonificações e cartelas continuam integralmente simuladas.
