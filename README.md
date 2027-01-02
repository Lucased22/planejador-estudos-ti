# Planejador de Estudos TI

Aplicação web pessoal para planejar e acompanhar estudos para concursos de TI. O mesmo usuário acessa o Plano, as Sessões de estudo e as Revisões no computador e no celular, com os dados na nuvem e sem custo de operação no MVP.

O sistema ajuda a decidir o próximo Bloco, registrar o tempo realmente estudado, lembrar Revisões espaçadas e acompanhar o andamento. Não inclui banco de questões, correção de respostas, mentoria, leitura de PDF nem chamada a serviços de IA.

A especificação completa está em `docs/`. Em conflito entre este resumo e os documentos de requisitos, os documentos vencem.

## Estado atual

O projeto já tem código. O que funciona hoje:

- criar conta, entrar e sair com e-mail e senha;
- recuperar a sessão em outro dispositivo com a mesma conta;
- preencher o fuso horário com o do navegador no primeiro acesso e editá-lo no perfil;
- criar e editar Planos em branco e escolher o Plano ativo;
- criar Planos a partir dos Modelos de plano embutidos ou de um Modelo de plano em JSON, com prévia e confirmação;
- cadastrar, editar, ativar e desativar Disciplinas e acompanhar o estado dos Tópicos;
- informar a Disponibilidade semanal e as durações e gerar a primeira Volta do Ciclo;
- ver o próximo Bloco na tela inicial, pular e reordenar Blocos pendentes;
- consultar a Previsão diária, com avisos de dia curto e de prazo insuficiente;
- medir o tempo do próximo Bloco com um Cronômetro retomável em outro dispositivo;
- registrar Sessões de estudo manualmente, avançar o Ciclo, consultar o histórico e editar ou apagar Sessões;
- recalcular os Blocos pendentes ao mudar a Prioridade de uma Disciplina ou ativá-la e desativá-la;
- acompanhar no Painel o tempo da semana, a distribuição, o aproveitamento, as Revisões e a Sequência de estudos;
- arquivar Planos, consultar o histórico deles e excluí-los definitivamente;
- exportar todos os dados em JSON e restaurá-los como Planos novos;
- agendar Revisões ao concluir Tópicos, concluí-las, adiá-las ou dispensá-las;
- isolar os dados de cada usuário no banco (RLS);
- acessar o app publicado em [planejador-estudos-ti.pages.dev](https://planejador-estudos-ti.pages.dev).

Todas as funcionalidades do MVP estão implementadas. O procedimento de cópia e recuperação está em `docs/exportacao-e-restauracao.md`.

## Funcionalidades do MVP

| Área | O que o sistema fará |
|---|---|
| Conta | E-mail e senha, sessão entre dispositivos, fuso horário por usuário |
| Planos | Criar em branco, editar, escolher o Plano ativo, arquivar e excluir com confirmação |
| Modelo de plano | Usar um modelo embutido (ANPD, Banco Central, BNB e TJAM) ou importar JSON gerado por LLM externa, com prévia e confirmação |
| Disciplinas e Tópicos | Peso, dificuldade, ordem, conclusão e dispensa |
| Ciclo e Previsão | Voltas proporcionais à Prioridade, próximo Bloco, pular, reordenar e previsão diária |
| Estudo | Registro manual, Cronômetro retomável e Sessão parcial com tempo real |
| Revisões | Intervalos de 1, 7 e 30 dias após concluir um Tópico |
| Painel | Tempo semanal, distribuição, aproveitamento, Revisões pendentes e Sequência de estudos |
| Dados | Editar e apagar Sessões, exportar JSON e restaurar como Planos novos |

Fora do MVP: `RF13` (edição completa na prévia dos modelos e colagem de listas), banco de questões, PDF, IA no aplicativo, edição offline e backend próprio.

## Estrutura de pastas

```text
planejador-estudos-ti/
├── docs/                      requisitos, stack, arquitetura, ADRs, edital e formato do Modelo de plano
│   ├── adr/
│   ├── agents/
│   └── editais/
├── documents/                 proposta pós-MVP de Conteúdo Base
├── src/
│   ├── app/                   roteador, navegação, store de sessão e tela inicial
│   ├── modules/auth/          login, perfil e fuso horário
│   ├── modules/plans/         Planos, Plano ativo e Modelos de plano
│   ├── modules/subjects/      Disciplinas e Tópicos
│   ├── modules/scheduling/    Disponibilidade, Voltas, próximo Bloco e Previsão
│   ├── modules/study-sessions/  Sessões de estudo e histórico
│   ├── modules/reviews/       Revisões
│   ├── modules/dashboard/     Painel
│   ├── shared/                componentes, tema e carga de dados reutilizados entre módulos
│   ├── styles/                tokens e estilos globais dos temas claro e escuro
│   ├── infrastructure/supabase/  cliente e repositórios; único lugar que fala com o Supabase
│   ├── App.vue
│   └── main.ts
├── supabase/
│   ├── migrations/            schema versionado
│   └── config.toml
├── tests/
│   ├── unit/                  regras e serviços sem banco
│   └── integration/           persistência contra o Supabase local
├── public/                    arquivos estáticos, inclusive fallback de rotas do Pages
├── AGENTS.md                  regras para quem implementa
├── GLOSSARY.md                vocabulário de domínio
└── README.md
```

Detalhes em `docs/03-arquitetura-e-pastas.md`.

Fluxo do código: página ou componente → serviço de aplicação → repositório → Supabase. Componentes Vue não chamam o cliente Supabase diretamente.

## Stack

- Vue 3, TypeScript, Vite, Vue Router e Pinia
- Supabase Free (PostgreSQL, Auth e API)
- Vitest e Vue Test Utils
- Cloudflare Pages Free para a publicação estática
- Chart.js
- Node.js LTS e npm

## Como rodar

Pré-requisitos: Node.js LTS, npm, Docker Desktop e a CLI do Supabase já listada nas dependências de desenvolvimento.

```bash
npm install
cp .env.example .env.local
```

No Windows (PowerShell):

```powershell
Copy-Item .env.example .env.local
```

1. Abra o Docker Desktop.
2. Suba o Supabase local e aplique as migrações:

```bash
npx supabase start
```

   Se o Supabase local já estava rodando quando você puxou migrações novas, aplique-as com `npx supabase migration up --local`.

3. Copie a URL e a chave `anon` exibidas pelo comando para `.env.local`. A chave `service_role` não vai para o front-end.
4. Inicie o app:

```bash
npm run dev
```

O Vite sobe em `http://localhost:5173`. Rotas atuais: `/entrar`, `/`, `/planos`, `/planos/novo`, `/planos/:id/editar`, `/planos/:id/disciplinas` e `/perfil`.

## Comandos

```bash
npm run lint              # ESLint e verificação de tipos
npm run test              # testes unitários
npm run test:integration  # RLS e persistência; precisa do Supabase local e de .env.local
npm run build             # gera dist/
npm run check:secrets     # procura segredos em dist/
npm run preview           # serve o build localmente
```

Os testes de integração são pulados quando `VITE_SUPABASE_ANON_KEY` não está definida.

## Documentação

| Documento | Conteúdo |
|---|---|
| `docs/01-requisitos-e-regras.md` | Escopo, RF/RNF, regras de negócio e aceite mínimo |
| `docs/02-especificacao-tecnica.md` | Stack, publicação, limites e custo zero |
| `docs/03-arquitetura-e-pastas.md` | Módulos, entidades e testes prioritários |
| `docs/modelo-de-plano.md` | JSON de importação e prompt para LLM externa |
| `docs/editais/anpd-2026-cargo-4.md` | Modelo embutido da ANPD 2026, Cargo 4 |
| `docs/editais/catalogo-modelos-ti.md` | Catálogo dos modelos embutidos (`RF14`) |
| `docs/seguranca.md` | Matriz de acesso, CI e práticas de segurança |
| `docs/adr/` | Escritas transacionais e importação sem IA no app |
| `GLOSSARY.md` | Termos de domínio |
| `AGENTS.md` | Convenções de código, testes e Git |

Issues do MVP: [GitHub Issues](https://github.com/Lucased22/planejador-estudos-ti/issues).

## Publicação

| Ambiente | Interface | Banco e autenticação |
|---|---|---|
| Local | `http://localhost:5173` | Supabase local em `http://127.0.0.1:54321` |
| Produção | [planejador-estudos-ti.pages.dev](https://planejador-estudos-ti.pages.dev) | Projeto Supabase Free `Planejador-de-estudos` (`thbhqmwszgzodgwepzzu`, `sa-east-1`) |

O Cloudflare Pages Free compila (`npm run build`) e publica `dist/` a cada push na `main`. As variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` de produção ficam nas configurações do projeto no Pages; a segunda guarda a chave pública (`sb_publishable_...`). O arquivo `public/_redirects` faz as rotas internas funcionarem ao recarregar. Nenhum serviço pago faz parte do MVP.

As migrações de produção são aplicadas manualmente, **antes** de o código que depende delas chegar à `main`:

```bash
npx supabase login
npx supabase link --project-ref thbhqmwszgzodgwepzzu
npx supabase db push --linked --dry-run   # confere o que será aplicado
npx supabase db push --linked
```

Não use `npx supabase config push`: ele levaria a configuração local, como o endereço `localhost`, para a produção. Mantenha `.env.local` apontando para o Supabase local.

Com a confirmação de e-mail ativa em produção, o serviço de e-mail padrão do Supabase só envia para membros da organização e limita o envio a 2 mensagens por hora.
