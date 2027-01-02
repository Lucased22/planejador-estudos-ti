# Arquitetura e organização de pastas

## Direção

Aplicação única com módulos por funcionalidade. A interface chama serviços de aplicação, que utilizam repositórios para persistência. Regras puras de planejamento ficam independentes de Vue e do fornecedor de banco.

O código atual cobre `auth` (conta, sessão e perfil com fuso horário), `plans` (criação, edição, ativação, arquivamento, exclusão, exportação e restauração de Planos e criação por Modelo de plano embutido ou importado), `subjects` (Disciplinas e Tópicos), `scheduling` (Disponibilidade, Voltas, próximo Bloco, Previsão e recálculo), `study-sessions` (Cronômetro, registro manual, histórico, edição e exclusão), `reviews` (agendamento e acompanhamento de Revisões), `dashboard` (Painel), o roteamento e o cliente Supabase.

## Estrutura atual

~~~text
planejador-estudos-ti/
├── docs/
│   ├── adr/
│   ├── agents/
│   ├── editais/
│   ├── 01-requisitos-e-regras.md
│   ├── 02-especificacao-tecnica.md
│   ├── 03-arquitetura-e-pastas.md
│   ├── exportacao-e-restauracao.md
│   └── modelo-de-plano.md
├── src/
│   ├── app/
│   │   ├── components/
│   │   ├── router/
│   │   ├── stores/
│   │   └── views/
│   ├── modules/
│   │   ├── auth/
│   │   ├── plans/
│   │   ├── subjects/
│   │   ├── scheduling/
│   │   ├── study-sessions/
│   │   ├── reviews/
│   │   └── dashboard/
│   ├── shared/
│   ├── styles/
│   ├── infrastructure/
│   │   └── supabase/
│   ├── App.vue
│   └── main.ts
├── supabase/
│   ├── migrations/
│   └── config.toml
├── tests/
│   ├── unit/
│   └── integration/
├── public/
├── package.json
├── vite.config.ts
├── AGENTS.md
├── GLOSSARY.md
└── README.md
~~~

`src/shared/` guarda apenas o que já é reutilizado entre módulos.


## Interface e navegação

- `src/styles/` reúne o CSS global: `tokens.css` (cores dos temas claro e escuro, tipografia, espaçamento, raios e foco), `base.css`, `layout.css` e `components.css` (botões, campos, cartões, listas, alertas, confirmações e indicadores). Estilos de uma única tela ficam no próprio componente e usam os tokens.
- `src/shared/` oferece `AppIcon`, `PageHeader`, `EmptyState`, `SaveFeedback`, `ErrorAlert`, `LoadState` e `ThemeSwitcher`.
- O tema (Claro, Escuro ou Sistema) é uma preferência do navegador, guardada em `localStorage` por `useTheme` e aplicada por um script em `index.html` antes da primeira pintura.
- `src/app/components/` contém a navegação principal (barra lateral no desktop, barra inferior e menu "Mais" em telas menores) e as abas entre as páginas de um mesmo Plano.
- `src/modules/plans/stores/usePlanNavStore.ts` mantém os Planos exibidos na navegação. A store é atualizada a cada troca de rota e quando uma tela recarrega ou restaura Planos.

## Organização interna

Cada módulo pode conter views, components, services, repositories e types conforme a necessidade. Criar somente pastas utilizadas. Componentes compartilhados entram em shared quando houver reutilização concreta.

- auth — conta (e-mail e senha), sessão e perfil com fuso horário.
- plans — criação, edição, seleção, arquivo, exportação e restauração de planos, além da validação e importação do Modelo de plano (função pura).
- subjects — disciplinas, tópicos e prioridades.
- scheduling — cálculo do ciclo, previsão e reorganização.
- study-sessions — cronômetro, registros manuais e histórico.
- reviews — agendamento e acompanhamento de revisões.
- dashboard — consultas e indicadores agregados.
- infrastructure/supabase — inicialização do cliente e adaptadores de persistência.

## Dados e relacionamentos

- user_profiles — fuso horário IANA válido e versão do perfil; a migração inicial cria a tabela, a seguinte rejeita fuso inválido e a terceira concede os privilégios de acesso pela API.
- study_plans — proprietário, nome, data da prova, indicação de plano ativo, arquivamento e versão. Criação e ativação passam pelas funções `create_study_plan`, `create_study_plan_from_model` e `activate_study_plan`, e arquivamento e exclusão por `archive_study_plan` e `delete_study_plan`; a versão muda só quando o conteúdo do plano muda.
- subjects — disciplina do plano, com nome único no plano, peso, dificuldade, indicação de ativa, ordem de cadastro e versão.
- topics — tópicos da disciplina, em ordem, com estado (pendente, concluído ou dispensado) e versão.
- weekly_availability — uma linha por plano, com os minutos de cada dia da semana (segunda a domingo), as durações de bloco e de revisão e a versão.
- cycle_items — número da volta, ordem, duração, estado (pendente ou concluído) e referência à disciplina. Gravados pela função `create_cycle_round`, reordenados por `reorder_cycle_items` e recalculados por `recalculate_cycle`. O tópico é sugerido ao abrir o bloco e registrado na sessão.
- study_sessions — tempo real, tipo, data, disciplina, tópico opcional, bloco opcional, contagens opcionais e versão. Gravadas pela função `record_study_session`, editadas por `update_study_session` e apagadas por `delete_study_session`.
- review_settings — intervalos de revisão do plano e versão.
- topic_completions — tópico e data de cada conclusão.
- reviews — tópico, conclusão de origem, intervalo, vencimento, estado, sessão gerada e versão.
- timer_state — no máximo uma linha por usuário, com bloco, início do trecho em andamento, tempo acumulado, pausa e versão. Alterado pelas funções `start_study_timer`, `set_study_timer_paused`, `finish_study_timer` e `discard_study_timer`.

Identificadores de usuários são associados às contas do serviço de autenticação. O histórico de sessões permanece separado dos blocos pendentes. Arquivar um plano preserva seus registros.

## Responsabilidades e fluxo

1. A página recebe a ação do usuário e valida os campos.
2. O serviço de planejamento calcula a distribuição a partir de pesos, dificuldades e disponibilidade.
3. O repositório persiste o ciclo e suas alterações de forma consistente.
4. Ao finalizar um estudo, registrar o tempo real. Ao concluir um tópico, criar as revisões sem duplicação.
5. O painel consulta os registros concluídos e calcula os indicadores.

## Testes prioritários

- Distribuição com capacidade zero, pesos distintos e disponibilidade reduzida; coberto em `tests/unit/cycle-rules.spec.ts` e `tests/integration/scheduling.spec.ts`.
- Próximo bloco, pulo, reordenação e geração da volta seguinte; coberto em `tests/unit/block-rules.spec.ts` e `tests/integration/scheduling.spec.ts`.
- Previsão com blocos inteiros, período de questões, revisões e avisos; coberto em `tests/unit/forecast.spec.ts`.
- Sessão parcial com manutenção ou encerramento do restante; coberto em `tests/integration/study-sessions.spec.ts` e `tests/unit/session-rules.spec.ts`.
- Cronômetro único, retomado em outro dispositivo, com confirmações e finalização idempotente; coberto em `tests/unit/timer-rules.spec.ts`, `tests/unit/timer-card.spec.ts` e `tests/integration/study-timer.spec.ts`.
- Revisão sem duplicação após repetição da gravação, adiamento e reabertura; coberto em `tests/unit/review-rules.spec.ts` e `tests/integration/reviews.spec.ts`.
- Edição, exclusão e conflito de versão de sessões sem alterar o bloco; coberto em `tests/integration/study-sessions.spec.ts`.
- Reorganização sem alteração do histórico; reordenação coberta em `tests/integration/study-sessions.spec.ts` e recálculo em `tests/unit/recalculation.spec.ts` e `tests/integration/recalculation.spec.ts`.
- Indicadores do painel: semana no fuso do usuário, aproveitamento sem dados, sequência de estudos e tempo realizado; coberto em `tests/unit/dashboard-metrics.spec.ts` e `tests/integration/dashboard.spec.ts`.
- Arquivamento com histórico consultável e exclusão em cascata só de plano arquivado; coberto em `tests/integration/plan-archive.spec.ts`.
- Isolamento de perfil entre dois usuários (RLS); já coberto em `tests/integration/profile-rls.spec.ts`.
- Criação idempotente, Plano ativo único, conflito de versão e isolamento de planos; coberto em `tests/integration/plans.spec.ts`.
- Cadastro, estados, conflito de versão e isolamento de disciplinas e tópicos; coberto em `tests/integration/subjects.spec.ts`.
- Acesso aos dados da mesma conta em dois navegadores.
- Validação do Modelo de plano: marcação de bloco de código, limites, disciplina sem tópicos, nome repetido, chaves desconhecidas, data passada e erros em português; coberto em `tests/unit/plan-model-rules.spec.ts` e `tests/unit/plan-model-view.spec.ts`.
- Criação de plano por importação repetida não duplica o plano; coberto em `tests/integration/plan-model.spec.ts`.
- Exportação e restauração de uma cópia de teste; coberto em `tests/unit/export-rules.spec.ts` e `tests/integration/export-restore.spec.ts`.

## Evolução

Adicionar modelos de editais e importação de listas em módulos próprios quando houver uso validado. Manter resolução de questões, processamento de PDF e recursos de IA fora do MVP. Caso surja necessidade de processamento no servidor, avaliar uma função hospedada ou um backend dedicado conforme custo e volume.
