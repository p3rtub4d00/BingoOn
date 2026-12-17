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

## Mercado Pago
O token legado permanece em `MERCADOPAGO_ACCESS_TOKEN`. OAuth utiliza `MERCADOPAGO_CLIENT_ID`, `MERCADOPAGO_CLIENT_SECRET` e o callback HTTPS próprio do BingoOn. A assinatura legada permanece em `MERCADOPAGO_WEBHOOK_SECRET`; quando o OAuth usa outra aplicação, configure também `MERCADOPAGO_OAUTH_WEBHOOK_SECRET`. Ambas exigem HMAC válido e a confirmação continua consultando o pagamento e conferindo o recebedor original. A autorização de uma conta Mercado Pago exige que seu titular conclua o fluxo no painel; não é simulada pela configuração do servidor.

## Verificação desta entrega
Passaram os testes direcionados de licença, vendas, Pix e OAuth. A execução ampliada encontrou 14 falhas também reproduzidas no código anterior à integração; elas não foram tratadas como aprovação da suíte completa nem corrigidas fora deste escopo.

## Demonstração e publicidade
O campo `demoMode` da licença é controlado no Master. Ativo, desabilita novas vendas manuais, Pix de cartelas e Pix de publicidade, com aviso público e no administrador. Não altera bots, cartelas/prêmios anteriores ou confirmação de pagamentos já emitidos. Não cria checkout gratuito. Prazo normal de atualização: até 60 segundos de consulta + 15 segundos do aviso no navegador.

A administração de publicidade passou para o Bingo Master, por instalação. `/admin/ads/*` exige a chave de licença em Authorization Bearer, usada somente na comunicação entre servidores; a sessão do administrador locatário não autoriza essas rotas. Menus de publicidade foram removidos do administrador. O formulário público, os registros, o Pix, o upload e a exibição continuam neste BingoOn, preservando o funcionamento e os dados existentes. Não há transferência silenciosa da conta recebedora de anúncios.

## Demonstração gratuita e painéis sem senha
A página inicial mostra os pacotes como gratuitos quando `demoMode` estiver ativo e encaminha a emissão para `/demonstracao/cartelas`. O banner apresenta os acessos sem senha a `/demonstracao/admin` e `/demonstracao/cambista`. O aviso também identifica dados fictícios e ausência de prêmio real.

Esses painéis são versões de teste isoladas: configurações, cambistas, créditos, emissões, cartelas e sorteio são simulados no navegador de cada visitante. Nada é gravado nos modelos de vendas, vencedores, administradores, cambistas ou pagamentos reais; não é feita requisição ao Mercado Pago. A simulação reconhece linha horizontal, vertical, diagonal e cheia. As cartelas impressas levam aviso sem valor financeiro. Os visitantes não são inscritos em rodadas reais com cartelas gratuitas.

Acesso HTTP às páginas e assets de demonstração exige modo ativo confirmado pelo servidor. Ao desativá-lo no Master, o navegador encerra a área de teste na próxima consulta e a home restaura os preços normais. As senhas reais permanecem configuradas. Os endereços de login encaminham visitantes para os painéis de teste durante a demonstração; o proprietário pode acessar o formulário real com `/admin/login.html?real=1` ou `/cambista/login.html?real=1` e autenticar normalmente. Isso não remove a senha nem concede sessão administrativa a visitantes.

## Credenciais temporárias solicitadas para testes
`ALLOW_TEST_CREDENTIALS=true` autoriza explicitamente a senha de teste definida pelo proprietário nas variáveis de bootstrap. Sem essa opção, a validação forte continua obrigatória. Configure `ADMIN_BOOTSTRAP_PASSWORD`, `CAMBISTA_BOOTSTRAP_USER` e `CAMBISTA_BOOTSTRAP_PASSWORD` no Render, nunca no código. O bootstrap grava hashes bcrypt; não deposita créditos e preserva o saldo de um cambista existente. O fingerprint impede reaplicar o bootstrap a cada reinício depois de uma troca manual. Para concluir os testes, configure senhas fortes novas e remova/desative `ALLOW_TEST_CREDENTIALS` no mesmo deploy. Enquanto a demonstração estiver ativa, os formulários reais permanecem acessíveis com `?real=1`.

## Publicidade central da rede

O BingoOn consulta a publicidade do Master usando a mesma conexão de licença. O módulo `lib/publicidade-rede.js` mantém a chave apenas no servidor, valida os endereços das imagens e atualiza as campanhas com cache de 15 segundos. O telão consulta a lista a cada 30 segundos. Os anúncios centrais são combinados aos anúncios locais antigos enquanto estes continuam vigentes; as novas campanhas são cadastradas somente em Publicidade da rede, no Master.

O QR Code usa `/api/ads/portal` para apontar diretamente à página pública do Master. `/anuncie` redireciona para o Master. O fluxo local anterior continua disponível com `anuncie.html?legacy=1` para compras já emitidas. As APIs locais de planos e pagamento ficam preservadas por compatibilidade; não apagar essas rotas antes de conciliar compras e campanhas antigas.

A limpeza está documentada em `LIMPEZA.md`. O Pix do Bingo original continua intocado.

## Validação dos comprovantes de prêmio

Os comprovantes emitidos em Meus prêmios e na tela do jogo incluem um QR Code vetorial e link clicável, assinados no servidor com HMAC-SHA256, vinculados ao domínio e ao registro original. O módulo `lib/validacao-comprovante.js` exige `BASE_URL` HTTPS e `COMPROVANTE_VALIDACAO_SECRET` com pelo menos 32 caracteres; instalações sem essa chave específica podem usar `SESSION_SECRET` estável como fallback. Guarde a chave de validação com os backups: substituí-la invalida os links já emitidos. Nenhuma chave vai para o navegador.

A página `/validar-premio/:id/:token` consulta `/api/comprovantes/:id/:token` sem cache e permanece disponível durante bloqueio da licença. O link não realiza pagamentos nem identifica quem o apresenta. Compare nome, sorteio, cartela e valor. Visitantes veem nome e telefone parcialmente ocultos; administradores autenticados veem os dados completos. Código adulterado, registro inexistente, prêmio virtual ou indisponibilidade não produzem validação positiva.

A confirmação continua exclusivamente no POST administrativo de pagamento, que altera Pendente para Pago uma única vez e registra data e responsável. Registros pagos antes desta atualização podem não ter data de pagamento; a tela informa essa ausência sem inventar horário. O QR continua o mesmo após o pagamento e consulta o status atual. A lista de vencedores tem o atalho Conferir comprovante. Comprovantes antigos devem ser reemitidos para receber o QR Code; não houve exclusão de prêmios ou alteração de valores.
