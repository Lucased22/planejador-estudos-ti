# Conteúdo Base para concursos de TI

**Status** — Proposta pós-MVP. Pesquisa realizada em 29/12/2026.

## Objetivo

Permitir que uma pessoa sem edital definido crie um Plano de preparação generalista para concursos de TI. O Conteúdo Base oferece Disciplinas, Tópicos e Prioridades sugeridas. A pessoa revisa a seleção e gera seu próprio Ciclo com a disponibilidade que informar.

O documento propõe um comportamento para uma etapa posterior ao MVP. A especificação fechada em `docs/01-requisitos-e-regras.md` permanece vigente para o MVP. A implementação futura deve registrar a decisão de escopo e atualizar os documentos oficiais antes de entrar no produto.

## Benchmarking

| Referência | Observação | Aplicação proposta |
|---|---|---|
| [Cebraspe — ANPD, Cargo 4](https://cdn.cebraspe.org.br/concursos/ANPD_26/arquivos/FADDE4A9EB6170A9F36B0D8CB754C2BDA4DAC115D16022CF436ACE3E681DC242.html) | O edital separa conhecimentos básicos e específicos de TI, incluindo segurança, dados e redes. | Organizar o catálogo em base geral e TI. Usar os temas como referência, sem reproduzir o edital inteiro. |
| [FGV — Dataprev 2024](https://conhecimento.fgv.br/sites/default/files/concursos/dataprev_edital_0.pdf) | Os perfis de TI incluem análise de negócio, arquitetura e sustentação, desenvolvimento e dados. | Permitir selecionar áreas de interesse e retirar tópicos pouco relevantes. Não assumir que toda prova cobra tudo. |
| [FGV — TCE/PE 2025](https://conhecimento.fgv.br/sites/default/files/concursos/tce-pe-edital-de-abertura-30.05.2025.pdf) | O edital inclui área de análise de TI e atribuições relacionadas a controle e governança. | Oferecer governança e legislação como opções relevantes para determinados objetivos. |
| [Concursei](https://www.concursei.app/ajuda/criar-ciclo) | A apresentação do produto associa edital verticalizado, ciclo por peso e registro de sessões. | Reutilizar a estrutura Disciplina → Tópico e acompanhar o estudo no Plano criado. |
| [Aprovado](https://aprovadoapp.com/pt/ajuda) | A ajuda descreve divisão de tempo entre matérias e acompanhamento do tempo dedicado. | Exibir a distribuição prevista e permitir ajustes antes da criação. |
| [SabiApp](https://sabiapp.com.br/) | O fornecedor apresenta acervo pré-cadastrado e ciclos manuais ou automáticos. | Oferecer um ponto de partida editável e confirmar a seleção antes de criar o Plano. |
| [Gran — ciclo de estudos](https://blog.grancursosonline.com.br/ciclo-de-estudos/amp/) | Descreve uma sequência que continua após interrupções, com tempo e importância por disciplina. | Manter a posição no Ciclo independentemente do dia da semana. |
| [Carpenter e colaboradores — revisão sobre estudo espaçado](https://pdf.retrievalpractice.org/spacing/Carpenter_etal_2012_EDPR.pdf) | A revisão de pesquisas descreve benefícios de distribuir sessões ao longo do tempo. | Preservar o mecanismo de Revisões do projeto. A pesquisa não estabelece os pesos do catálogo nem um intervalo ideal universal. |

As páginas comerciais descrevem os produtos pelos próprios fornecedores. A comparação não verifica seus algoritmos ou comprova superioridade de um método. Os editais representam cargos e épocas específicos. As sugestões abaixo são escolhas de curadoria e ainda precisam de validação com usuários. Não representam frequência estatística de cobrança.

## Comportamento proposto

### Entrada e seleção

1. Na criação de um Plano, oferecer **Usar Conteúdo Base de TI**, junto às opções de criação manual e de Modelo de plano.
2. Mostrar a versão do catálogo, uma explicação de que não há edital vinculado e as Disciplinas sugeridas.
3. Oferecer a seleção inicial generalista. A pessoa pode incluir ou desmarcar Disciplinas, editar nomes, pesos, dificuldades e Tópicos e alterar sua ordem.
4. Oferecer conjuntos de interesse opcionais, como desenvolvimento, infraestrutura e segurança, dados e governança. Ao selecionar um conjunto, mostrar quais itens serão adicionados antes de aplicar. Evitar duplicar Disciplinas já selecionadas.
5. Solicitar o nome do Plano, a Disponibilidade semanal, a duração do Bloco e a duração da Revisão. A data da prova é opcional e começa vazia.
6. Exibir a prévia com Disciplinas, Tópicos, pesos, dificuldades e distribuição do Ciclo. Mostrar a quantidade de Blocos por Disciplina e a capacidade considerada.
7. Criar o Plano somente após confirmação. Usar a mesma seleção para criar os registros e o Ciclo pelos serviços já previstos para o MVP.
8. Exibir o próximo Bloco e permitir continuar pelas funções usuais de estudo.

Cancelar antes da confirmação não grava dados. Voltar uma etapa preserva a edição durante a criação. Se houver falha de gravação, manter a seleção e permitir nova tentativa sem duplicar o Plano.

### Catálogo inicial sugerido

Os pesos são valores iniciais editáveis de 1 a 5. A dificuldade inicial é 2 em todas as Disciplinas até a pessoa indicar sua base. A coluna inicial indica quais Disciplinas entram selecionadas na proposta generalista. Os Tópicos são exemplos de início da trilha e devem passar por revisão editorial antes da publicação.

| Disciplina | Peso | Inicial | Tópicos sugeridos |
|---|---:|---|---|
| Língua Portuguesa | 4 | Sim | Interpretação de textos, coesão, sintaxe, concordância, reescrita |
| Raciocínio Lógico | 4 | Sim | Proposições, equivalências, lógica de argumentação, análise combinatória, probabilidade |
| Direito Administrativo | 3 | Sim | Princípios, atos administrativos, poderes, agentes públicos, responsabilidade do Estado |
| Direito Constitucional | 3 | Não | Direitos fundamentais, organização do Estado, administração pública, poderes |
| Programação e Engenharia de Software | 5 | Sim | Algoritmos, estruturas de dados, orientação a objetos, requisitos, testes, métodos ágeis |
| Bancos de Dados | 5 | Sim | Modelagem relacional, normalização, SQL, transações, índices, NoSQL |
| Redes de Computadores | 4 | Sim | Modelos OSI e TCP/IP, endereçamento, protocolos, redes sem fio, diagnóstico |
| Segurança da Informação | 5 | Sim | Controle de acesso, criptografia, gestão de riscos, segurança de redes, resposta a incidentes |
| Sistemas Operacionais | 3 | Sim | Processos, memória, sistemas de arquivos, Linux, fundamentos de Windows |
| Governança e Gestão de TI | 3 | Sim | Governança, COBIT, ITIL, gestão de serviços, gestão de projetos |
| Desenvolvimento Web e APIs | 3 | Não | HTTP, HTML e CSS, JavaScript, APIs REST, autenticação de APIs |
| Dados e Inteligência Artificial | 3 | Não | Estatística básica, preparação de dados, aprendizado supervisionado, avaliação de modelos |
| Infraestrutura e Nuvem | 3 | Não | Virtualização, contêineres, modelos de serviço, redes em nuvem, observabilidade |
| Legislação e Proteção de Dados | 3 | Não | LGPD, princípios de tratamento, direitos dos titulares, agentes de tratamento |
| Língua Inglesa | 2 | Não | Leitura técnica, vocabulário, interpretação, conectores |

Os Tópicos da tabela são rótulos iniciais. Na implementação editorial, dividir conteúdos amplos em Tópicos estudáveis, ordenar pré-requisitos e evitar sobreposição entre Disciplinas. Os conjuntos de interesse reutilizam os mesmos identificadores do catálogo.

| Conjunto opcional | Disciplinas que pode sugerir |
|---|---|
| Desenvolvimento | Programação e Engenharia de Software, Desenvolvimento Web e APIs, Bancos de Dados |
| Infraestrutura e segurança | Redes de Computadores, Sistemas Operacionais, Infraestrutura e Nuvem, Segurança da Informação |
| Dados | Bancos de Dados, Dados e Inteligência Artificial, Programação e Engenharia de Software |
| Governança | Governança e Gestão de TI, Direito Administrativo, Legislação e Proteção de Dados |

Os conjuntos são atalhos de seleção. Uma pessoa pode combinar conjuntos e editar a seleção resultante. Não há obrigação de estudar todas as áreas.

### Geração do Ciclo

- Usar o cálculo de `scheduling` previsto em `RN02`, `RN03`, `RN04` e `RN12`. O Conteúdo Base fornece entradas e não mantém um algoritmo próprio.
- A Prioridade é o produto de peso e dificuldade. A distribuição reserva ao menos um Bloco por Disciplina ativa e distribui as sobras pelo maior resto. A ordenação segue o rodízio ponderado suave com desempate estável pela ordem de cadastro.
- A Disponibilidade limita a Previsão por dia. A sequência do Ciclo continua após faltas e não associa Disciplinas a dias fixos.
- Se a capacidade não comportar um Bloco por Disciplina ativa, explicar a insuficiência e permitir ajustar a Disponibilidade, a duração ou a seleção antes de gerar. A regra definitiva para esse caso depende da resolução da ambiguidade de capacidade de `RN04` no motor do MVP.
- Exemplo ilustrativo com quatro Disciplinas, 300 minutos semanais e Blocos de 30 minutos em dias que comportam os Blocos. Com Prioridades 10, 8, 6 e 4, a reserva de um Bloco por Disciplina deixa seis para distribuir. Pelo maior resto, a volta recebe 3, 3, 2 e 2 Blocos, respectivamente. A distribuição é uma sugestão de planejamento e não uma previsão de cobrança.
- Revisões seguem as regras do Plano e contam na capacidade diária conforme `RN05`. Não são criadas apenas por selecionar o catálogo. Sessões e tempo realizado só surgem por registro efetivo.

## Dados e integração

### Catálogo

Manter o catálogo inicial versionado no repositório, em arquivo de dados incluído no build. Ele deve conter identificador estável, versão, nome e descrição do catálogo, Disciplinas com identificadores estáveis, nomes, pesos sugeridos, dificuldades sugeridas e Tópicos ordenados. Os conjuntos de interesse referenciam identificadores de Disciplina.

Validar o catálogo em testes automatizados. Exigir identificadores únicos, referências válidas, nomes não vazios, pesos de 1 a 5, dificuldades de 1 a 3 e Tópicos não vazios. Respeitar os limites do Modelo de plano quando compartilhar seu validador. A seleção manual pode seguir as regras de `RF03` para Disciplinas sem Tópicos.

O catálogo não exige serviço externo, IA, leitura de PDF ou banco de questões. Uma nova versão é publicada junto à aplicação após revisão das fontes. Registrar a origem editorial e as alterações de cada versão.

### Plano do usuário

- Copiar os valores confirmados para o Plano, suas Disciplinas e seus Tópicos. Cada usuário pode editá-los independentemente.
- Guardar a origem e a versão do catálogo como metadados opcionais do Plano, se necessários para identificar sua procedência. Caso persistidos, criar migração versionada e incluí-los na exportação e restauração.
- Criar Plano, Disciplinas e Tópicos atomicamente e com identificador de tentativa reutilizado em novas tentativas. Gerar o Ciclo pelo fluxo existente, respeitando as garantias transacionais desse fluxo.
- Uma atualização do catálogo não altera Planos existentes. A pessoa pode criar outro Plano com a versão atual. Sincronização automática e mesclagem de versões ficam fora desta proposta.
- Manter RLS por proprietário, controle de versão em edições e histórico associado ao Plano original. Arquivar ou excluir um Plano segue `RN07`.
- Na restauração, preservar os dados do Plano exportado mesmo se o catálogo de origem tiver mudado ou estiver indisponível.

## Regras de interface

- Mostrar claramente **Conteúdo Base de TI** e informar que a seleção é uma sugestão sem vínculo com edital.
- Exibir nomes e quantidades em português, com campos rotulados e operação por teclado em telas a partir de 360 px.
- Permitir revisar todas as alterações antes da confirmação. Exibir erros junto ao campo e manter os dados digitados em caso de falha.
- Impedir criação com nome vazio, nenhuma Disciplina ativa ou Disponibilidade inválida. Os limites de peso, dificuldade e duração seguem `RF03` e `RF04`.
- Se houver um Plano ativo, não alterá-lo durante a prévia. Ao criar, explicitar a seleção do novo Plano como ativo e aplicar a regra de seleção única do produto.

## Critérios de aceite

1. Sem informar edital ou data de prova, a pessoa consegue selecionar o catálogo, informar Disponibilidade e revisar o Ciclo.
2. Ao desmarcar uma Disciplina e editar um peso, a prévia e a distribuição refletem a seleção atual.
3. Combinar conjuntos que compartilham uma Disciplina não cria duplicatas.
4. Confirmar duas vezes após uma falha de resposta cria apenas um Plano e um conjunto de registros.
5. Cancelar não cria registros. Uma falha de gravação mantém a seleção para nova tentativa.
6. A próxima atividade usa o motor comum de Ciclo e continua da posição pendente após interrupção.
7. Publicar uma nova versão do catálogo preserva os Planos e o histórico anteriores.
8. Um usuário não consegue ler ou alterar Planos de outro usuário. Exportar e restaurar preserva a seleção personalizada.
9. Disponibilidade insuficiente gera orientação para ajuste e não cria um Ciclo inválido.
10. A seleção, a prévia e a confirmação funcionam por teclado e em largura de 360 px.

## Fora do escopo desta proposta

Editais de outras áreas, atualização automática de Planos existentes, recomendação por desempenho, geração por IA, importação de PDF, banco de questões e comparação estatística de incidência. Modelos de editais específicos e importação JSON continuam com os fluxos definidos para o MVP.
