# Prestação de contas dos cambistas

## Fluxo

- Novas vendas manuais não exigem créditos. O cambista recebe do cliente, retém sua comissão e deve repassar o líquido ao administrador.
- Venda, cartelas, comissão e aumento do repasse pendente são gravados na mesma transação MongoDB. Sem suporte a transação, a emissão falha sem lançamento parcial.
- Comissão manual tem status `retida`; nunca entra na lista de comissão online a pagar. O repasse manual fica pendente até a confirmação integral por venda, feita por administrador.
- O botão “Confirmar repasse recebido” deve ser usado apenas depois de conferir o dinheiro. A baixa registra data e administrador. Repetições não fazem nova baixa.
- Link e QR Code continuam com o mesmo identificador de afiliado. Comissão online só é registrada na confirmação do Pix, com status pendente para a administração pagar. Não há compensação automática entre repasses manuais e comissões online.
- Comissão padrão inicial: 30%, preservando a regra anterior. Admin > Cambistas permite mudar entre 0 e 100%, com duas casas decimais. Cada venda manual e cada novo Pix preservam sua porcentagem; alterar o padrão não recalcula o passado. Pix emitido antes desta atualização mantém a regra original de 30%.
- Cada cambista pode ter um limite de repasse pendente em reais. Zero significa sem limite configurado. A checagem do limite e a dívida usam a mesma escrita transacional para evitar ultrapassagem por vendas simultâneas. Receber um repasse libera o limite correspondente.
- Uma chave persistida no navegador identifica cada emissão. Após falha ou resposta perdida, o painel recupera a mesma venda e as mesmas cartelas. Reimprimir não gera nova venda, comissão ou repasse. Não limpe os dados do navegador enquanto houver uma venda sem resposta confirmada.
- Cambistas bloqueados perdem acesso às consultas protegidas no próximo pedido. Os endpoints de movimentação novos exigem sessão administrativa e origem local; a venda manual exige sessão ativa e licença operacional.

## Histórico do modelo de créditos

Não há conversão automática nem exclusão: saldos e transações antigos continuam no banco. O administrativo mostra “Crédito legado”; o cambista também vê seu crédito antigo quando positivo. Esse saldo deve ser conferido e acertado separadamente pela administração, antes de combinar a nova operação com cada cambista.

Vendas manuais anteriores já descontaram créditos: não ganham dívida ou comissão retroativa. Continuam no histórico de vendas. A nova prestação vale apenas para novas vendas manuais. Comissões online anteriores continuam com valores e situação originais. A antiga rota de adicionar créditos responde HTTP 410, inclusive para páginas antigas.

## Atualização da VPS

1. Aguarde terminar qualquer emissão em andamento e faça o pull com `cd ~/BingoOn && git pull --ff-only`.
2. Reinicie com `sudo systemctl restart bingoon`.
3. Recarregue os painéis com Ctrl + F5. Nenhuma variável de ambiente ou dependência nova.
4. Em Admin > Cambistas, confira a comissão padrão e defina os limites de repasse desejados.
5. Confira uma venda manual autorizada: total, comissão e líquido devem bater nos dois painéis. Confirme o recebimento apenas após receber o dinheiro.
6. Confira uma compra online autorizada: a comissão deve aparecer a pagar e não deve aumentar o repasse manual.

Não reverta para o modelo de créditos após novas vendas sem antes conciliar os lançamentos novos. A branch de restauração preserva o código anterior; ela não desfaz transações no banco.

## Verificação

Testes específicos cobrem emissão sem créditos, valores em centavos, porcentagens congeladas, repetição de pedidos, falhas com rollback, concorrência, limites, baixa repetida, proteção das rotas e recuperação no painel após resposta perdida. A suíte completa ainda possui as mesmas 32 falhas anteriores, verificadas contra a main anterior à alteração; não são testes aprovados. A validação na VPS depende da atualização e conferência operacional.
