# Exportação e restauração

Procedimento de cópia e recuperação dos dados de estudo (`RF12`, `RNF08`, `RN28`). A Exportação é diferente do [Modelo de plano](modelo-de-plano.md), que só cria um Plano com Disciplinas e Tópicos.

## Exportar

1. Entre na conta e abra **Perfil → Exportação e restauração**.
2. Clique em **Exportar dados (JSON)**.
3. Guarde o arquivo `planejador-estudos-AAAA-MM-DD.json` em local seguro. Ele contém todo o seu histórico sem criptografia.

Faça isso periodicamente. O plano gratuito do Supabase não oferece backups automáticos diários.

## Restaurar

1. Entre na conta que vai receber os dados e abra **Perfil → Exportação e restauração**.
2. Clique em **Escolher arquivo de Exportação** e selecione o arquivo.
3. Confira a prévia e clique em **Restaurar como Planos novos**.

Os Planos são criados como cópias, com novos identificadores. Nada do que já existe na conta muda, então restaurar o mesmo arquivo duas vezes gera duas cópias. Para remover uma cópia, arquive e exclua o Plano.

## Testar em uma conta separada

Faça este teste antes do uso regular e repita-o de tempos em tempos.

1. Na conta principal, anote a quantidade de Planos, de Sessões e de Revisões pendentes de um Plano e gere a Exportação.
2. Abra uma janela anônima e crie uma conta de teste com outro e-mail. Se o cadastro estiver desativado em produção, crie o usuário no painel do Supabase, em **Authentication → Users**.
3. Configure na conta de teste o mesmo fuso da conta principal e restaure o arquivo.
4. Confira em **Planos** se todos aparecem, inclusive os arquivados, e se o Plano ativo é o mesmo.
5. Compare Sessões, Revisões, Ciclo e Painel com o que foi anotado.
6. Confirme que a conta principal continua igual.
7. Ao terminar, arquive e exclua os Planos da conta de teste ou remova o usuário no painel do Supabase.

O mesmo fluxo é coberto automaticamente por `tests/integration/export-restore.spec.ts`.

## Formato

Arquivo JSON de até 20 MB. Na validação, aparecem os 20 primeiros erros e o total dos demais. Os tipos completos estão em `src/modules/plans/types.ts`.

| Campo | Conteúdo |
|---|---|
| `format` | Sempre `planejador-estudos-ti/export` |
| `schema_version` | `1` |
| `exported_at` | Instante da geração |
| `profile` | `{ "timezone": ... }` ou `null`. Informativo; a restauração não altera o Perfil |
| `plans` | Lista de Planos |

Cada Plano traz `id`, `name`, `exam_date`, `is_active`, `archived_at`, `created_at`, `availability`, `review_intervals`, `subjects` (com `topics`), `cycle_items`, `study_sessions`, `topic_completions` e `reviews`. Os nomes seguem as colunas do banco. Os identificadores servem apenas para ligar os registros dentro do arquivo.

Ficam de fora credenciais da conta, configuração do serviço, versões de registro e o Cronômetro em andamento.

## Implementação

- `export_user_data` lê tudo em uma única consulta, sujeita à RLS.
- `restore_user_data` grava tudo em uma transação. Os novos identificadores derivam do usuário e de um identificador da restauração gerado no navegador, de modo que repetir a mesma tentativa não duplica os Planos.
