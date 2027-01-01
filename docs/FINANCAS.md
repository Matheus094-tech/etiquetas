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

## Piloto Open Finance (Pluggy Passport, titular individual)

1. Troque a senha temporária do Nexo por uma exclusiva e forte antes de ativar a leitura bancária. Não habilite o acesso enquanto estiver usando a senha de testes.
2. No [Pluggy Passport](https://passport.pluggy.ai/), autorize apenas o Itaú de sua titularidade pelo fluxo oficial, selecione a conexão em **Acesso via API** e obtenha Client ID, Client Secret e itemId. Não envie os valores por chat nem os coloque no repositório.
3. Na Netlify, configure estas variáveis **somente para Functions**, no contexto de deploy preview enquanto testamos: `NEXO_PLUGGY_CLIENT_ID`, `NEXO_PLUGGY_CLIENT_SECRET`, `NEXO_PLUGGY_ITEM_ID`, `NEXO_PLUGGY_OWNER_ID` (UUID exibido na área Pessoal/Hoje/Open Finance, identificador do titular). Configure também `NEXO_NEON_DATA_URL` com a URL HTTPS da Data API do Neon (sem /rest/v1), caso VITE_NEON_URL não esteja disponível em runtime. Não use prefixo VITE_ para segredos. Reimplante o preview após criar as variáveis.
4. No Nexo, abra o livro **Pessoal · privado**, aba Hoje. O backend valida o JWT na Data API Neon e exige livro pessoal com o titular configurado antes de consultar a Pluggy. A tela consulta automaticamente ao abrir e a cada 15 minutos visíveis; isso lê o último saldo já coletado pelo Passport, que pode atualizar diariamente. Valide os valores e datas com o banco real.
5. Esta fase é somente consulta de saldos BRL de contas bancárias, sem limites, faturas ou extratos importados, sem acesso de outros titulares, sem Pix e sem alterações no livro. A consulta não persiste saldos nem altera previsões. Conciliação, atualização sem app aberto e compartilhamento com a Casa requerem próxima fase, validação da cobertura e confirmação das condições contratuais de uso. Para revogar, remova as credenciais do ambiente e revogue o consentimento no Passport/banco.
6. A API Key é mantida em memória no servidor por até 100 minutos; não é enviada ao navegador. O endpoint não retorna CPF, número de conta, credenciais ou dados brutos. A resposta tem no-store. Teste backend com `npx vitest run netlify/tests/nexo-bank.test.mjs` usando exclusivamente dados simulados. A função não deve ser habilitada na main por enquanto.

### Visão inicial e integração pausada

A tela Hoje mostra saldo líquido registrado (contas + reservas + movimentos não vinculados), separado de crédito disponível. A janela de 14 dias inclui entradas e saídas previstas, inclusive vencidas, sem contar VA/VR ou limite como dinheiro. Baixas pedem conta e data; transferências são apenas registros.

O piloto bancário fica desativado por padrão. Para retomá-lo após validação e consentimento, além das credenciais privadas documentadas, são necessários os sinalizadores explícitos `VITE_NEXO_BANK_ENABLED=true` (build) e `NEXO_BANK_ENABLED=true` (servidor). Nunca inserir segredos em variáveis VITE.

### Controles de cartão
Aplicar `docs/finance-card-controls.sql` no Neon antes de ativar os controles avançados. O cliente detecta a coluna de limite; sem a atualização, mantém o fluxo anterior. A operação `finance_card_adjust` registra uma baixa ou um estorno e reduz os itens em aberto da mesma fatura em uma única transação. Estornos não entram no saldo bancário. A baixa exige uma conta do mesmo livro. O valor esperado impede baixar uma fatura alterada por outro usuário sem atualizar.

O limite disponível é uma **estimativa** baseada no limite manual menos todas as faturas pendentes cadastradas (inclusive recorrências futuras), não um limite consultado no banco. O simulador não grava compras. Alterações de parcelas são individuais. Estornos superiores ao saldo da fatura não são suportados nesta versão. Pagamentos e estornos consolidados têm histórico próprio e não podem ser reabertos pelo editor genérico. Para corrigir uma baixa consolidada, será necessário um fluxo de reversão específico.
