# Planejador de Estudos TI

Aplicação web pessoal para planejar e acompanhar estudos para concursos de TI. O mesmo usuário acessa o Plano, as Sessões de estudo e as Revisões no computador e no celular, com os dados na nuvem e sem custo de operação no MVP.

O sistema ajuda a decidir o próximo Bloco, registrar o tempo realmente estudado, lembrar Revisões espaçadas e acompanhar o andamento. Não inclui banco de questões, correção de respostas, mentoria, leitura de PDF nem chamada a serviços de IA.

A especificação completa está em `docs/`. Em conflito entre este resumo e os documentos de requisitos, os documentos vencem.

## Estado atual

O projeto já tem código. O que funciona hoje:

- criar conta, entrar e sair com e-mail e senha;
- recuperar a sessão em outro dispositivo com a mesma conta;
- preencher o fuso horário com o do navegador no primeiro acesso e editá-lo no perfil;
- isolar o perfil de cada usuário no banco (RLS).

Ainda não implementado: Planos, Disciplinas, Tópicos, Ciclo, Previsão, Cronômetro, Sessões, Revisões, Painel, exportação e publicação. A tela inicial autenticada é um ponto de partida até essas fatias existirem.

## Funcionalidades do MVP

| Área | O que o sistema fará |
|---|---|
| Conta | E-mail e senha, sessão entre dispositivos, fuso horário por usuário |
| Planos | Criar em branco, editar, escolher o Plano ativo, arquivar e excluir com confirmação |
| Modelo de plano | Usar o modelo da ANPD 2026 – Cargo 4 ou importar JSON gerado por LLM externa, com prévia e confirmação |
| Disciplinas e Tópicos | Peso, dificuldade, ordem, conclusão e dispensa |
| Ciclo e Previsão | Voltas proporcionais à Prioridade, próximo Bloco, pular, reordenar e previsão diária |
| Estudo | Registro manual, Cronômetro retomável e Sessão parcial com tempo real |
| Revisões | Intervalos de 1, 7 e 30 dias após concluir um Tópico |
| Painel | Tempo semanal, distribuição, aproveitamento, Revisões pendentes e Sequência de estudos |
| Dados | Editar e apagar Sessões, exportar JSON e restaurar como Planos novos |

Fora do MVP: `RF13` (outros modelos e colagem de listas), banco de questões, PDF, IA no aplicativo, edição offline e backend próprio.

## Estrutura de pastas

```text
planejador-estudos-ti/
├── docs/                      requisitos, stack, arquitetura, ADRs, edital e formato do Modelo de plano
│   ├── adr/
│   ├── agents/
│   └── editais/
├── src/
│   ├── app/                   roteador, store de sessão e tela inicial
│   ├── modules/auth/          login, perfil e fuso horário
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

Os módulos `plans`, `subjects`, `scheduling`, `study-sessions`, `reviews` e `dashboard` entram em `src/modules/` conforme forem implementados. Detalhes em `docs/03-arquitetura-e-pastas.md`.

Fluxo do código: página ou componente → serviço de aplicação → repositório → Supabase. Componentes Vue não chamam o cliente Supabase diretamente.

## Stack

- Vue 3, TypeScript, Vite, Vue Router e Pinia
- Supabase Free (PostgreSQL, Auth e API)
- Vitest e Vue Test Utils
- Cloudflare Pages Free para a publicação estática
- Chart.js quando o Painel for implementado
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

3. Copie a URL e a chave `anon` exibidas pelo comando para `.env.local`. A chave `service_role` não vai para o front-end.
4. Inicie o app:

```bash
npm run dev
```

O Vite sobe em `http://localhost:5173`. Rotas atuais: `/entrar`, `/` e `/perfil`.

## Comandos

```bash
npm run lint              # ESLint e verificação de tipos
npm run test              # testes unitários
npm run test:integration  # RLS e persistência; precisa do Supabase local e de .env.local
npm run build             # gera dist/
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
| `docs/adr/` | Escritas transacionais e importação sem IA no app |
| `GLOSSARY.md` | Termos de domínio |
| `AGENTS.md` | Convenções de código, testes e Git |

Issues do MVP: [GitHub Issues](https://github.com/Lucased22/planejador-estudos-ti/issues).

## Publicação

A interface compilada (`dist/`) vai para o Cloudflare Pages Free. O arquivo `public/_redirects` faz as rotas internas funcionarem ao recarregar. O banco e a autenticação de produção ficam no projeto Supabase hospedado. Nenhum serviço pago faz parte do MVP.
