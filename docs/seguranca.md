# Segurança

Este documento descreve os controles do Planejador de Estudos TI. Como o repositório é público, ele não contém dados de usuários, números de produção nem detalhes de falhas ainda abertas.

## Matriz de acesso (`RNF07`)

Todas as tabelas do schema `public` têm Row Level Security. O visitante sem login (`anon`) não acessa nenhuma tabela nem função exposta. O usuário autenticado só alcança as próprias linhas.

| Tabela | Visitante | Dono (acesso direto) | Outro usuário |
|---|---|---|---|
| `user_profiles` | Nenhum | Lê | Nenhum |
| `study_plans` | Nenhum | Lê | Nenhum |
| `subjects` | Nenhum | Lê | Nenhum |
| `topics` | Nenhum | Lê | Nenhum |
| `weekly_availability` | Nenhum | Lê | Nenhum |
| `cycle_items` | Nenhum | Lê | Nenhum |
| `study_sessions` | Nenhum | Lê | Nenhum |
| `timer_state` | Nenhum | Lê | Nenhum |
| `review_settings` | Nenhum | Lê | Nenhum |
| `topic_completions` | Nenhum | Lê | Nenhum |
| `reviews` | Nenhum | Lê | Nenhum |

Nenhuma tabela aceita escrita direta. Toda gravação passa pelas funções abaixo, que exigem a versão esperada do registro. `update_subject` só aceita mudanças que dispensam o recálculo do Ciclo (`RN25`).

Escritas em Planos arquivados são recusadas, exceto a exclusão definitiva do Plano.

### Funções expostas

| Grupo | Funções | Com dados de outro usuário |
|---|---|---|
| Planos | `create_study_plan`, `create_study_plan_from_model`, `activate_study_plan`, `archive_study_plan` | Erro |
| Ciclo | `create_cycle_round`, `reorder_cycle_items`, `recalculate_cycle` | Erro |
| Sessões | `record_study_session`, `update_study_session` | Erro |
| Cronômetro | `start_study_timer`, `set_study_timer_paused`, `finish_study_timer` | Erro |
| Revisões | `complete_topic`, `set_topic_status`, `update_review`, `complete_review`, `save_review_settings` | Erro |
| Escritas com versão | `save_user_profile`, `update_study_plan`, `create_subject`, `update_subject`, `create_topic`, `update_topic`, `save_weekly_availability` | Erro |
| Exclusões idempotentes | `delete_study_plan`, `delete_study_session`, `discard_study_timer` | Sem efeito |
| Escopo da própria conta | `get_study_timer`, `export_user_data`, `restore_user_data` | Só dados de quem chama |

As funções internas `lock_own_topic`, `lock_own_review` e `restored_id` não podem ser chamadas pela API. `is_valid_timezone` apenas consulta a lista pública de fusos do PostgreSQL.

## Verificação contínua

- `tests/integration/security-access.spec.ts` exercita cada tabela e função com um visitante e duas contas. O teste falha quando surge uma tabela ou função exposta sem cobertura.
- `.github/workflows/ci.yml` roda lint, testes, build e integração em Supabase local a cada PR. Testes pulados reprovam o CI.
- `npm run check:secrets` procura chaves privadas, tokens e JWTs administrativos em `dist/`.
- O Dependabot propõe atualizações de dependências npm e de GitHub Actions.
- `supabase/inventory.sql` lista privilégios, RLS e funções sem ler dados de usuários. Compare o resultado do ambiente local com o de produção depois de cada migração.

## Regras e cotas no banco

As funções transacionais conferem datas, Revisões, Blocos e reuso de identificadores (`docs/adr/0003-limites-conferidos-no-banco.md`). As cotas por conta e os limites de frequência estão na `RN29`. Contadores de frequência e registros de restauração ficam no schema `private`, que a API não expõe. `tests/integration/db-invariants.spec.ts` cobre essas regras.

Os scripts em `supabase/rollback/` desfazem a migração correspondente. Para usá-los, copie o conteúdo para uma nova migração.

## Cabeçalhos HTTP

`public/_headers` define os cabeçalhos enviados pelo Cloudflare Pages:

- `Content-Security-Policy` aceita apenas scripts e estilos do próprio site e conexões com o projeto Supabase de produção. Ao trocar de projeto, atualize `connect-src`.
- `frame-ancestors 'none'` e `X-Frame-Options` impedem que o site seja exibido dentro de outra página.
- `Permissions-Policy` desliga câmera, microfone, localização e outros recursos sem uso.
- O cabeçalho `Access-Control-Allow-Origin` padrão do Pages é removido.

Scripts embutidos no HTML são bloqueados. Por isso o tema inicial fica em `public/theme.js`. `npm run preview` aplica os mesmos cabeçalhos, apontando para o Supabase configurado localmente.

## Autenticação

- Senhas novas têm no mínimo 10 caracteres (`RN30`). O login não aplica esse mínimo.
- Cadastro e recuperação respondem de forma neutra. A neutralidade completa do cadastro depende da confirmação de e-mail ligada no Supabase.
- "Sair" encerra só a sessão atual. "Sair de todos os dispositivos", no Perfil, revoga todas. Um token de acesso já emitido em outro dispositivo vale até expirar.
- O Cloudflare Turnstile protege login, cadastro e recuperação quando `VITE_TURNSTILE_SITE_KEY` está definida.

### Opções gratuitas de SMTP

O e-mail padrão do Supabase só entrega para membros da equipe. Levantamento de janeiro de 2027:

| Serviço | Limite gratuito | Domínio próprio |
|---|---|---|
| Gmail com senha de app | Cerca de 500 por dia | Não |
| Brevo | 300 por dia | Exigido para autenticação do remetente |
| Resend | 100 por dia, 3.000 por mês | Exigido para enviar a terceiros |

Sem domínio próprio, a opção viável é uma conta Gmail dedicada ao projeto.

### Ordem de ativação em produção

1. No painel do Supabase, configure o SMTP, ligue a confirmação de e-mail e cadastre as URLs exatas `https://planejador-estudos-ti.pages.dev` e `https://planejador-estudos-ti.pages.dev/nova-senha`.
2. Crie um widget Turnstile e defina no Pages `VITE_TURNSTILE_SITE_KEY` e `VITE_PASSWORD_RECOVERY=true`.
3. Publique o front e confira que o widget aparece.
4. No Supabase, ative o CAPTCHA Turnstile com a chave secreta e defina o tamanho mínimo de senha 10.

Sem SMTP, mantenha `VITE_PASSWORD_RECOVERY` desligada. Não use `supabase config push`, que levaria a configuração local para produção.

## Contas administrativas

As contas do GitHub, do Supabase e da Cloudflare devem usar autenticação em dois fatores. A chave `service_role` nunca entra no repositório nem no front-end.
