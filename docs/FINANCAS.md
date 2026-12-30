# Finanças do Casa Nexo

Acesse /financas no modo autenticado. O modo de etiquetas continua independente. O módulo depende das tabelas e políticas Neon já previstas na migração 002. Não execute novamente migrations aplicadas. Confirme que a Data API usa o JWT do morador e que a Casa possui livros ativos.

## Primeiro uso

1. Escolha o livro. O pessoal é a primeira opção quando disponível. Todos os moradores ativos têm acesso ao compartilhado. Atualize para consultar mudanças feitas pelo outro aparelho.
2. Lance o saldo atual uma vez como entrada realizada (saída se negativo). Inclua os próximos compromissos. O total da fatura é uma única saída. Não repita compras, seguros ou assinaturas já incluídos nela.
3. No painel VA e VR, registre recargas e gastos. A estimativa diária divide o saldo atual pelos dias até o fim do mês, incluindo hoje.
4. A agenda traz os vencimentos até a data escolhida. Paguei e Recebi confirmam manualmente o movimento. Em Realizados, use Reabrir para desfazer uma baixa. Para corrigir valores, cancele a previsão e recadastre. A série gera valores iguais por mês, preservando o dia original quando possível, sem ajuste de feriados.
5. O menor saldo considera saídas antes das entradas no mesmo dia e inclui atrasos. O LIS serve apenas para estimar o déficit descoberto. O cenário de empréstimo é temporário até a confirmação. A soma das prestações futuras é nominal. Para avaliar antecipação, informe o valor de quitação atual do banco. Não registre novamente prestações já descontadas do salário líquido.

## Importação privada

Na Agenda, selecione um arquivo JSON e revise a prévia antes do envio. Use apenas um livro de destino por arquivo. Os IDs das transações são globais e reaproveitar um arquivo em outro livro causará conflito. Máximo de 800 itens por lote e 1 MB. Cada entrada tem os campos de Entry em src/finance/flow.ts. Valores inteiros em centavos, data AAAA-MM-DD, UUID estável e notes nexo.cash.v1 ou nexo.food.v1. O módulo filtra somente essas duas origens. Não versionar exportações pessoais. Em caso de falha de rede, atualize e confira os registros antes de repetir.

## Homologação

Teste com dois logins distintos e valores fictícios. Confira leitura e baixa de um item compartilhado, rejeição pela API de acesso cruzado aos livros individuais e bloqueio para ex-membro ou outra casa. Confira os cartões no celular e o modo legado sem configuração. Nenhum botão executa operações bancárias. Sem conexão automática ao banco emissor, atualização em tempo real ou cálculo de encargos.

## Transferências internas
Na aba Hoje, escolha **Transferir entre contas**, selecione origem e destino do mesmo livro e informe valor/data já realizada. A API usa uma única linha nativa `kind=transfer` com `account_id` e `destination_account_id`; as restrições existentes do banco exigem contas distintas e do mesmo livro/casa. Não gera receita/despesa. Uma transferência registrada altera ambos os saldos e o LIS disponível, preservando o saldo consolidado. Cancelar registro desfaz apenas a representação do Nexo, não movimenta dinheiro no banco. A importação JSON de planos continua restrita a despesas e receitas. Não registre novamente uma transferência já refletida em uma conferência de saldo sem antes reconciliar os valores.
