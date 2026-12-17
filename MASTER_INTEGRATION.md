# Integração BingoOn / Bingo Master

Cada instalação tem banco próprio e uma licença própria no Master. Configure no ambiente do BingoOn:

- `BINGO_MASTER_URL`: origem HTTPS do Master, sem credenciais.
- `BINGO_MASTER_ID`: ID do cadastro.
- `BINGO_MASTER_KEY`: chave gerada no cadastro (segredo, não versionar).

A consulta autenticada ocorre no servidor a cada 60 segundos, com timeout de 8 segundos, sem seguir redirecionamentos. O painel administrativo mostra a situação e o vencimento sem exibir a chave. O Master registra a última comunicação. Alterações de vencimento, suspensão e liberação são reconhecidas em até um ciclo de consulta.

Suspensão, vencimento ou revogação bloqueiam novos Pix regulares/especiais e geração manual pelo administrador ou cambista. O bloqueio não cancela Pix já emitidos, não impede confirmar pagamentos anteriores, consultar cartelas/prêmios ou concluir rodadas de compras já pagas. Não altera regras de sorteio, prêmios ou bots.

Uma falha de rede tem tolerância de até 15 minutos desde a última validação bem-sucedida neste processo; depois disso novas vendas ficam indisponíveis. Ao reiniciar sem validar, não há liberação automática. Bloqueios explícitos nunca ganham tolerância. Sem nenhuma das três variáveis a aplicação mantém modo independente; configuração parcial bloqueia vendas. O proprietário do servidor pode remover a integração: este controle não é DRM contra quem controla o código/ambiente.

## Operação
Ao rotacionar a licença no Master, atualize `BINGO_MASTER_KEY` na instalação e publique novamente. Não reutilize a mesma licença em clientes diferentes. O Master administra licença e cadastro; esta etapa não provisiona serviços automaticamente nem migra publicidade. A instalação principal é cadastrada como própria, mensalidade zero, vencimento 2099-12-31 para não bloquear sua operação por uma mensalidade fictícia. Ajuste pelo Master quando necessário.

## Restauração
A branch `restauracao/antes-integracao-master` preserva o código anterior. Para retornar ao modo independente, remova as três variáveis da instalação e publique o código restaurado. Nunca aponte o MongoDB para o banco do Pix do Bingo.
