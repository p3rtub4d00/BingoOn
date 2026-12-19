# Indicações — demonstração isolada
Esta aplicação executa exclusivamente contas, compras e bonificações fictícias, em memória. Reiniciar apaga os dados. Não é parte do serviço de produção, não acessa MongoDB ou Pix e não emite cartelas válidas.
 
`node --test sandbox/indicacoes/server.test.cjs`
 
`node sandbox/indicacoes/server.cjs /caminho/Bingomaster/sandbox/indicacoes/index.html`
 
O servidor escuta apenas em 127.0.0.1:8787. Para acesso remoto, use túnel SSH local para essa porta; não exponha a demonstração na internet. A chave temporária do painel Master é impressa no terminal. Faça duas sessões separadas do navegador para testar compartilhamento, confirmação fictícia e atualização de saldo. No Master, ajuste o limite e desligue a campanha. A regra proposta considera somente a primeira compra regular confirmada por conta fictícia indicada; cada confirmação gera no máximo o limite configurado. As contas são fictícias, portanto não há validação de identidade real. Não há persistência nem integração com os painéis de produção.
