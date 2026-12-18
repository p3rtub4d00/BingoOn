# Cambistas: repasse integral, comissões e Pix

## Modelo financeiro autorizado

O cambista não precisa de créditos para novas vendas manuais. Ele recebe do cliente e deve repassar **o valor integral da venda** à administração. A comissão manual fica pendente para receber junto com as comissões online. Não há retenção ou desconto automático de comissão no repasse.

Exemplo: R$ 150 em vendas manuais e comissão de 30% geram R$ 150 a repassar e R$ 45 de comissão a receber. Uma venda online adicional de R$ 1 gera mais R$ 0,30 de comissão; o total a receber passa a R$ 45,30. O Pix online já entra na administração e não aumenta a dívida de repasse manual.

A porcentagem padrão começa em 30% e pode ser alterada em Admin > Cambistas, entre 0 e 100%, com duas casas decimais. Vendas e Pix já emitidos preservam sua porcentagem original. Os limites por cambista agora consideram o repasse integral pendente. Limite zero significa sem limite configurado.

## Ajuste dos registros existentes

Na inicialização, o sistema converte exclusivamente comissões manuais do modelo líquido que ainda tenham `status_pagamento=retida`, repasse pendente e nenhum Pix vinculado. A operação transacional soma a comissão ao valor devido e coloca a comissão como pendente de pagamento. No exemplo acima, R$ 105 líquidos de dívida tornam-se R$ 150 brutos, com R$ 45 de comissão pendente.

Cada registro preserva o valor anterior, o ajuste e a data da conversão. Reiniciar não aplica a conversão novamente. Acertos já recebidos pelo modelo líquido continuam concluídos, com sua comissão já retida. Cobranças Pix anteriores já emitidas preservam seu valor e contrato. Saldos e transações do antigo modelo pré-pago permanecem no banco para acerto separado; não viram dívida nem geram comissão retroativa. Divergências impedem a conversão, em vez de inventar saldos.

## Repasse por Pix

1. No painel do cambista, selecione até 100 vendas manuais pendentes e informe o e-mail.
2. O servidor soma os valores do banco e gera um único Pix Orders para a conta de produção conectada ao BingoOn. Não usa a conta do Master nem aceita valor ou recebedor informados pelo navegador.
3. As vendas ficam reservadas para aquela cobrança. Há somente uma cobrança aberta por cambista. Gerar, copiar ou escanear o QR Code não baixa a dívida.
4. A confirmação usa consulta autenticada ao Mercado Pago, conferindo ID, referência, valor integral, método Pix, BRL, produção e recebedor original.
5. Quando aprovado, o recebimento de todas as vendas selecionadas, a redução do saldo devido e o comprovante do acerto são gravados na mesma transação. Isso não paga comissões nem gera cartelas.
6. O webhook assinado, a consulta da tela e a conciliação em segundo plano podem confirmar o pagamento; repetições fazem uma única baixa. A conciliação consulta até 20 cobranças por minuto, sem emitir novos pagamentos.

O Pix usa prazo de 30 minutos. A passagem do prazo local esconde o QR Code, mas não libera as vendas sem consulta ao provedor. Antes de um acerto por fora, cancele o Pix e aguarde a confirmação do cancelamento. Se o pagamento tiver ocorrido durante o cancelamento, o sistema concilia o pagamento. Falhas e estados incertos mantêm a reserva.

Pedidos persistem corpo, referência, conta original e chave idempotente. Respostas perdidas são recuperadas por referência ou pela mesma requisição. Uma chave incerta não é trocada para forçar outra cobrança. Em caso de queda do processo durante a emissão, o bloqueio temporário dura até três minutos. Buscas de emissões antigas fora da janela de 30 dias exigem conciliação administrativa, sem emissão cega de outro Pix.

O registro do acerto contém identificador Mercado Pago, valor, data e vendas incluídas; não substitui o comprovante bancário. A conta conectada para novas cobranças pode mudar sem alterar o recebedor de um Pix anterior.

## Comissões pagas em conjunto

Admin > Comissões mostra um resumo por cambista com comissão manual, online e total pendente. Após efetuar o pagamento ao cambista, a administração usa **Confirmar pagamento total**. O botão apenas registra o pagamento: não faz transferência bancária.

Cada confirmação guarda um lote com as comissões selecionadas, total, data e administrador. A chave da operação permanece no navegador em caso de resposta perdida. Repetir confirma o mesmo lote; comissões surgidas depois não entram em um pagamento antigo. O histórico por venda continua disponível para auditoria.

O pagamento de comissões não altera o saldo de repasses. O recebimento do repasse não marca comissão como paga. Isso evita compensações escondidas e pagamentos duplicados.

## Atualização da VPS

1. Conclua as emissões em andamento e execute `cd ~/BingoOn && git pull --ff-only`.
2. Execute `sudo systemctl restart bingoon` e confira `sudo systemctl status bingoon --no-pager`.
3. Recarregue os painéis com Ctrl + F5. Nenhuma dependência ou variável de ambiente nova. Repasse Pix requer Orders e conta OAuth de produção, já usados nesta instalação.
4. Confira a conversão dos valores pendentes nos dois painéis, a comissão e os limites em Admin > Cambistas.
5. Teste um acerto autorizado: somente a confirmação real do Pix deve reduzir a dívida. Para marcar comissão paga, confira o pagamento realizado ao cambista antes da baixa.

A branch de restauração preserva o código anterior, mas não reverte transações ou conversões de banco. Depois da conversão para repasse integral, não retorne ao modelo líquido sem conciliar os registros.

## Verificação

Há testes de emissão, recuperação de resposta perdida, concorrência, validação do recebedor e do valor, webhook assinado, cancelamento, pagamento durante cancelamento, baixa transacional, comissões em lote e conversão sem duplicidade. A suíte completa ainda apresenta as mesmas 32 falhas anteriores, comparadas com a versão anterior; elas não são testes aprovados. A validação operacional na VPS depende da atualização pelo responsável.
