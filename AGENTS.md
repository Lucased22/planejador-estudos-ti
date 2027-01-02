# AGENTS.md — Planejador de Estudos TI

Aplicação web pessoal para planejar e acompanhar estudos para concursos de TI, acessível pelo mesmo usuário em vários dispositivos. A especificação do MVP está fechada. O código já cobre o esqueleto Vue, o login com e-mail e senha, o perfil com fuso horário a criação, edição e ativação de Planos o cadastro de Disciplinas e Tópicos a criação de Planos por Modelo de plano e a Disponibilidade com a geração das Voltas, o próximo Bloco, a Previsão diária e o Cronômetro, o registro manual, a edição e a exclusão de Sessões, as Revisões, o recálculo do Ciclo, o Painel, o arquivamento e a exclusão de Planos, e o app está publicado em `https://planejador-estudos-ti.pages.dev`. As demais funcionalidades do MVP ainda serão implementadas. Visão geral para pessoas: `README.md`.

## Fontes de verdade

Leia antes de qualquer mudança. Em conflito entre código e documento, o documento vence até ser atualizado explicitamente.

| Documento | Conteúdo |
|---|---|
| `docs/01-requisitos-e-regras.md` | Escopo do MVP, requisitos (RF/RNF), regras de negócio (RN) e aceite mínimo |
| `docs/02-especificacao-tecnica.md` | Stack, fluxo de dados, publicação, limites e política de custo zero |
| `docs/03-arquitetura-e-pastas.md` | Módulos, estrutura de pastas, entidades e testes prioritários |
| `GLOSSARY.md` e `docs/adr/` | Vocabulário de domínio e decisões registradas |
| `README.md` | Resumo do projeto, pastas, funcionalidades e como rodar |

Ao implementar algo ligado a um requisito ou regra, cite o identificador (`RF05`, `RN03`) no commit, no PR ou no teste correspondente. Se uma mudança alterar escopo, regra ou stack, atualize o documento no mesmo PR.

## Stack

- Vue 3 + TypeScript + Vite, Vue Router, Pinia, Chart.js.
- Supabase Free (PostgreSQL, Auth, API) via `@supabase/supabase-js`.
- Vitest + Vue Test Utils.
- Publicação estática no Cloudflare Pages Free (`*.pages.dev`).
- Node.js LTS e npm. Não usar yarn, pnpm ou bun.

Não adicionar frameworks, bibliotecas de UI ou dependências novas sem justificar no PR. Preferir APIs nativas e o que a stack já oferece.

## Comandos

```bash
npm install              # dependências
npm run dev              # servidor local
npm run build            # compila para dist/
npm run test             # testes unitários (tests/unit)
npm run test:integration # persistência (exige Supabase local e .env.local)
npm run lint             # lint e verificação de tipos
```

Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. Desenvolvimento e testes de integração usam o Supabase local (`npx supabase start`); o projeto hospedado fica só para produção.

Antes de concluir qualquer tarefa, rode `npm run lint`, `npm run test` e `npm run build`. Não declare uma tarefa concluída com algum deles falhando.

## Arquitetura

- Módulos por funcionalidade em `src/modules/`: `auth` (conta e perfil, incluindo fuso horário), `plans`, `subjects`, `scheduling`, `study-sessions`, `reviews`, `dashboard`.
- Fluxo em camadas: página/componente → serviço de aplicação → repositório → Supabase. Componentes Vue nunca chamam o cliente Supabase diretamente.
- O cliente Supabase e os adaptadores de persistência ficam só em `src/infrastructure/supabase/`.
- Regras de planejamento (ciclo, distribuição, previsão, revisões) são **funções puras e determinísticas**, sem dependência de Vue, Pinia ou Supabase, e são a parte mais testada do sistema (`RNF05`).
- Pinia guarda sessão e estado de interface, não regras de negócio.
- Criar pastas apenas quando houver arquivo para elas. Mover algo para `src/shared/` só quando houver reutilização concreta.

## Regras de negócio que o código não pode violar

- Tempo planejado nunca é contado como tempo realizado (`RN06`).
- Alterações no ciclo afetam apenas blocos pendentes; histórico de sessões é imutável por reorganização (`RN07`).
- Gravações repetidas não duplicam sessões nem revisões: operações de escrita devem ser idempotentes (`RN05`, `RN09`).
- Um único cronômetro ativo por usuário, com estado persistido para retomar em outro dispositivo (`RN09`).
- Acertos entre 0 e o total respondido; sem respostas, exibir "sem dados" em vez de 0% (`RN08`).
- Disponibilidade em minutos inteiros de 0 a 1440 por dia, com ao menos um dia positivo para gerar o ciclo (`RN02`).
- Arquivar preserva tudo; exclusão definitiva exige ação explícita e confirmação (`RN07`).

## Dados e segurança

- Toda alteração de schema é uma migração SQL versionada em `supabase/migrations/`. Nunca alterar o banco hospedado manualmente sem migração correspondente.
- Toda tabela nova acessada pela API precisa de `GRANT` explícito na migração, além da RLS. O Supabase não concede esses privilégios automaticamente.
- Push na `main` publica o front-end, mas não aplica migrações. Aplique-as em produção com `npx supabase db push --linked` antes de integrar o código que depende delas, somente com autorização do proprietário. Não rode `npx supabase config push`.
- Toda tabela com dados de usuário tem Row Level Security habilitada e políticas que restringem leitura e escrita ao proprietário (`RNF07`). A propriedade é garantida no banco, não só na interface.
- Escritas relacionadas (ex.: finalizar sessão e criar revisões) devem ser atômicas, usando função transacional no banco quando necessário.
- Conflitos entre dispositivos usam controle de versão do registro; não sobrescrever silenciosamente.
- Nunca commitar segredos. Usar `.env.local` (ignorado pelo git) e expor ao front-end apenas variáveis `VITE_` públicas (URL e chave anônima ou `sb_publishable_` do Supabase). As chaves `service_role` e `sb_secret_` vão para o código do cliente.

## Custo zero

- Usar exclusivamente planos gratuitos. Não ativar planos pagos, testes com renovação, domínio próprio, complementos, Pages Functions ou Workers (`RNF02`, `RNF09`).
- Ao se aproximar de uma cota gratuita, degradar a funcionalidade e avisar o usuário, preservando os dados. Qualquer custo depende de decisão explícita do proprietário.

## Interface

- Todo texto visível ao usuário em português do Brasil; datas formatadas em pt-BR respeitando o fuso escolhido (`RNF06`).
- Responsiva a partir de 360 px e operável por teclado, com rótulos acessíveis em campos e botões (`RNF01`).
- Exibir estado de gravação e falhas com opção de tentar novamente (`RNF04`). Não prometer funcionamento offline.

## Código

- TypeScript em modo `strict`. Evitar `any`; preferir tipos explícitos nas fronteiras dos módulos.
- Componentes com `<script setup lang="ts">` e Composition API.
- Identificadores, arquivos, tabelas e colunas em inglês (`study_plans`, `cycle_items`); textos de interface e documentação em português.
- Nomes: componentes em `PascalCase.vue`, composables `useAlgo.ts`, demais arquivos em `kebab-case.ts`, tabelas e colunas em `snake_case`.
- Usar os termos de domínio de `GLOSSARY.md` quando existir; não inventar sinônimos.
- Comentários só para explicar restrições que o código não mostra.

## Testes

- Testar comportamento externo, não detalhes de implementação.
- Regras de planejamento com testes unitários em `tests/unit/`; fluxos com persistência em `tests/integration/`.
- Cobrir no mínimo os cenários de "Testes prioritários" em `docs/03-arquitetura-e-pastas.md` e o "Aceite mínimo" em `docs/01-requisitos-e-regras.md`.
- Correção de bug acompanha um teste de regressão.

## Git

- Branch principal `main`. Trabalhar em branches curtas (`feat/...`, `fix/...`, `docs/...`, `chore/...`) e integrar via pull request.
- Mensagens de commit em português, no imperativo e curtas (ex.: "Adiciona cálculo do ciclo de estudos"), citando RF/RN quando aplicável.
- Não reescrever histórico de `main` nem usar `--force` em branches compartilhadas.

## Fora do escopo do MVP

Banco de questões integrado, correção de respostas, mentoria, leitura de PDF, recursos de IA, edição offline e backend próprio. Não implementar sem decisão registrada em ADR.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues (`Lucased22/planejador-estudos-ti`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
