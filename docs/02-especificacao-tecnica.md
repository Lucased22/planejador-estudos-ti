# Especificação técnica — Stack e operação

## Decisão

Aplicação web responsiva em Vue 3 e TypeScript, compilada com Vite e publicada como arquivos estáticos no Cloudflare Pages. Supabase Free fornece PostgreSQL e acesso por API com autenticação. A combinação elimina a necessidade de manter um servidor PHP para este MVP e pode operar sem mensalidade dentro das cotas gratuitas. O domínio fornecido pelo serviço é suficiente. Não há garantia de gratuidade ilimitada ou permanente.

## Banco recomendado

PostgreSQL hospedado no Supabase. Os dados possuem relações claras entre planos, disciplinas, tópicos, blocos, sessões e revisões. O modelo relacional facilita consultas e relatórios. O plano gratuito consultado oferece 500 MB por projeto, 5 GB de transferência de saída e pausa por baixa atividade durante uma semana. Os limites podem mudar. O banco local de cada navegador não atende à sincronização entre dispositivos.

Neon também oferece PostgreSQL gratuito e é uma alternativa viável. A escolha do Supabase reúne banco e autenticação na mesma plataforma. SQLite é útil para desenvolvimento local, mas exigiria um serviço central adicional para acesso simultâneo por dispositivos.

## Componentes

| Componente | Escolha | Papel |
|---|---|---|
| Interface | Vue 3, TypeScript e Vite | Páginas responsivas e compilação estática |
| Navegação | Vue Router | Rotas das telas |
| Estado | Pinia | Sessão e estado compartilhado de interface |
| Dados | Supabase JS e PostgreSQL | Persistência central e consultas |
| Identificação | Supabase Auth | Conta pessoal e acesso entre dispositivos |
| Gráficos | Chart.js | Indicadores simples, carregados só com o painel |
| Testes | Vitest e Vue Test Utils | Regras e componentes |
| Hospedagem | Cloudflare Pages Free | Publicação estática com endereço fornecido |

Não foi escolhido Laravel nesta versão porque uma aplicação PHP em produção exigiria hospedagem de execução adicional. Se o produto crescer e precisar de processamento no servidor, reavaliar essa decisão.

## Fluxo de dados

Navegador → aplicação Vue → serviço de dados da aplicação → API do Supabase → PostgreSQL. O planejamento é uma função determinística compartilhada pela interface e executada no navegador. A persistência de alterações relacionadas deve ser atômica, usando operação transacional no banco quando necessário. A propriedade dos dados deve ser aplicada na camada de dados hospedada.

### Consistência das gravações

- Identificadores de sessões, revisões e conclusões de tópico são UUIDs gerados no navegador; repetir a mesma gravação não cria registros novos. Revisões são únicas por tópico, intervalo e conclusão.
- A criação de plano também usa UUID gerado no navegador. Um índice único parcial garante no máximo um plano ativo por usuário.
- Criar plano em branco, trocar o plano ativo, gravar uma volta do ciclo, reordenar blocos pendentes, registrar sessão, finalizar sessão, criar plano com disciplinas e tópicos, concluir tópico, alterar revisões, refazer a volta arquivar ou excluir plano e restaurar uma exportação são funções transacionais no PostgreSQL chamadas por RPC (ver `docs/adr/0001-escritas-criticas-em-funcoes-transacionais.md`). O restante usa a API comum protegida por RLS.
- Os vencimentos das revisões são calculados no navegador. `complete_topic` grava a conclusão e as revisões, `set_topic_status` dispensa as pendentes ao reabrir, `complete_review` grava a sessão e conclui a revisão, e `update_review` e `save_review_settings` cuidam das demais escritas.
- Gravação repetida com versão desatualizada, mas com os mesmos valores já gravados, é aceita como repetição idempotente em planos, disciplinas, tópicos, disponibilidade, reordenação de blocos, sessões e revisões.
- A volta é calculada no navegador e gravada pela função `create_cycle_round`. Repetir o número de uma volta já gravada não tem efeito, e uma volta calculada com disponibilidade desatualizada é recusada.
- Pular e reordenar usam a função `reorder_cycle_items`, que recebe todos os blocos pendentes com suas versões e troca apenas as posições deles.
- A próxima volta é gerada pelo serviço de agendamento ao carregar uma volta sem blocos pendentes; quem concluir um bloco deve chamar `loadCurrent` em seguida. Alguns testes do ciclo ainda concluem blocos direto no banco local, via `docker exec`.
- A função `record_study_session` grava a sessão e atualiza o bloco vinculado na mesma transação. Após uma falha, o formulário só permite repetir a mesma gravação ou voltar ao histórico.
- Como `study_sessions` só é gravada por RPC, as funções `update_study_session` e `delete_study_session` conferem a versão e não alteram blocos. Apagar uma sessão que já não existe é aceito como repetição.
- O cronômetro é lido e alterado por RPC, com o horário do servidor. `finish_study_timer` usa o id do cronômetro como id da sessão e chama `record_study_session` na mesma transação em que limpa o cronômetro.
- A previsão é calculada no navegador a cada carregamento e não é gravada.
- O recálculo (`RN12`, `RN25`) é calculado no navegador e gravado pela função `recalculate_cycle`, que altera a disciplina e substitui os blocos pendentes na mesma transação, conferindo as versões lidas.
- Registros editáveis têm coluna de versão. Gravação com versão desatualizada é recusada; a interface avisa que o item foi alterado em outro dispositivo e recarrega, sem mesclagem automática.

### Importação de Modelo de plano

- Leitura, limpeza da marcação de bloco de código e validação são funções puras executadas no navegador, sem serviços externos.
- O sistema não chama nenhum serviço de IA e não lê PDF (ver `docs/adr/0002-importacao-por-llm-externa.md`).
- Cada tentativa de criação gera um UUID no navegador, reaproveitado em repetições do botão, para que a mesma importação não crie dois planos.
- A gravação usa a função `create_study_plan_from_model`, executada com os privilégios de quem chama e sujeita à RLS. Após uma falha, a prévia só permite repetir a mesma gravação ou sair para a lista de Planos.

### Exportação e restauração

- A exportação inclui todos os dados do usuário, inclusive planos arquivados, com o campo `schema_version`, exceto o cronômetro em andamento (`RN28`).
- A restauração importa os planos como novos registros na conta conectada. A validação do `RNF08` usa uma conta separada.
- Formato e procedimento em `docs/exportacao-e-restauracao.md`.

## Ambiente e publicação

- Desenvolvimento local com Node.js em versão LTS compatível com o Vite e gerenciador npm.
- Variáveis públicas em `.env.local` (a partir de `.env.example`): `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
- Supabase local via CLI do projeto e Docker Desktop (`npx supabase start`) para desenvolvimento e testes de integração; o projeto hospedado é usado apenas como produção.
- Manter migrações SQL versionadas e ambientes local e hospedado identificados.
- Toda tabela acessada pela API recebe `GRANT` explícito na migração, junto com a RLS. O Supabase não expõe tabelas novas automaticamente, e o ambiente local segue o mesmo comportamento.
- Compilar a aplicação com npm run build e publicar a saída dist no Cloudflare Pages.
- Ambientes: local em `http://localhost:5173` com Supabase em `http://127.0.0.1:54321`; produção em `https://planejador-estudos-ti.pages.dev` com o projeto Supabase `Planejador-de-estudos` (`thbhqmwszgzodgwepzzu`, região `sa-east-1`).
- O Pages publica automaticamente a cada push na `main`. Migrações de produção são aplicadas antes, manualmente, com `npx supabase db push --linked`. A configuração de autenticação de produção é mantida no painel do Supabase.
- Configurar a navegação de aplicação de página única para que links internos funcionem ao recarregar.
- Usar o endereço gratuito fornecido. Nenhum serviço pago é necessário para o escopo previsto.

## Operação e limites

O Supabase Free pode pausar projetos com baixa atividade. A retomada pode exigir ação no painel e causar indisponibilidade temporária. O plano gratuito não inclui backups automáticos diários. Manter exportações pessoais periódicas e cópias lógicas do banco fora do serviço. Testar a restauração em ambiente separado. As exportações da aplicação cobrem dados de estudo; contas e configuração do serviço exigem procedimento próprio.

O MVP depende de conexão com a internet para sincronizar. Exibir estado de gravação e avisar sobre falhas. Não prometer edição offline. Recarregar dados ao retornar à aplicação e tratar conflitos de edição entre dispositivos com controle de versão do registro.

## Fontes consultadas em 21/12/2026

- [Preços e limites do Supabase](https://supabase.com/pricing)
- [Pausa de projetos gratuitos](https://supabase.com/docs/guides/platform/free-project-pausing)
- [Backups do banco](https://supabase.com/docs/guides/platform/backups)
- [Integração Vue e Supabase](https://supabase.com/docs/guides/getting-started/quickstarts/vue)
- [Cloudflare Pages e Vue](https://developers.cloudflare.com/pages/framework-guides/deploy-a-vue-site/)
- [Plano gratuito do Neon](https://neon.com/docs/introduction/plans)

## Decisão de hospedagem e controle de custos

**Decisão confirmada** — usar Cloudflare Pages Free para hospedar a interface estática e Supabase Free para PostgreSQL, autenticação e API. A URL pública fornecida pelo Pages é `https://planejador-estudos-ti.pages.dev`. Vercel não integra a arquitetura escolhida.

### Política de custo zero

- Manter ambos os serviços exclusivamente em planos gratuitos. Não contratar domínio próprio, planos pagos, créditos ou períodos de teste com renovação paga.
- Publicar somente arquivos estáticos no Pages. A documentação consultada informa requisições estáticas gratuitas e ilimitadas. Pages Functions e Workers têm cotas próprias e podem gerar cobrança no plano pago. Eles ficam fora do MVP.
- O Pages Free possui limites de compilação e tamanho de arquivos. Consultar os limites vigentes antes de mudar a forma de publicação.
- O Supabase Free oferece 500 MB de banco por projeto e 5 GB de transferência de saída segundo a consulta de 21/12/2026. Projetos com baixa atividade podem ser pausados. Os limites e termos podem mudar.
- Acompanhar o consumo de banco e transferência no painel. Ao se aproximar de uma cota, revisar o uso, reduzir consultas ou suspender a funcionalidade afetada. Qualquer migração paga depende de decisão explícita do proprietário.
- Não habilitar complementos pagos nem alterar o plano automaticamente. Uma interrupção temporária é aceitável caso o limite gratuito impeça a operação.
- Manter exportações periódicas e testar a recuperação. O plano gratuito do Supabase não inclui backups automáticos diários.

### Referências de custo

- [Requisições estáticas e Functions](https://developers.cloudflare.com/pages/functions/pricing/)
- [Limites do Pages](https://developers.cloudflare.com/pages/platform/limits/)
- [Planos e preços do Workers](https://developers.cloudflare.com/workers/platform/pricing/)
- [Planos do Supabase](https://supabase.com/pricing)
- [Backups no Supabase Free](https://supabase.com/kb/faqs/platform/free-plan-backups)
