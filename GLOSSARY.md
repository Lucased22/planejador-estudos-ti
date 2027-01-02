# Planejador de Estudos TI

Vocabulário do planejamento e acompanhamento de estudos para concursos de TI por um único usuário em vários dispositivos.

## Planejamento

**Plano**:
Preparação do usuário para um objetivo, com nome e data de prova opcional. Reúne disciplinas, disponibilidade e ciclo.
_Avoid_: Projeto, cronograma, concurso

**Plano ativo**:
Plano não arquivado escolhido pelo usuário como foco atual. Há no máximo um por usuário.
_Avoid_: Plano atual, plano padrão, plano selecionado

**Modelo de plano**:
Arquivo JSON com nome, data da prova opcional e disciplinas com peso, dificuldade e tópicos em ordem. Serve para criar um plano por importação. Não inclui disponibilidade nem sessões.
_Avoid_: Template, plano JSON, importação

**Disciplina**:
Matéria de um plano, com peso de 1 a 5 e dificuldade de 1 a 3.
_Avoid_: Matéria, assunto

**Tópico**:
Parte de uma disciplina, estudada em ordem. Está pendente, concluído ou dispensado.
_Avoid_: Assunto, conteúdo, aula

**Tópico dispensado**:
Tópico que o usuário decidiu não estudar (já domina ou está fora do edital). Deixa de ser sugerido, sem ser apagado.
_Avoid_: Excluído, ignorado

**Prioridade**:
Peso multiplicado pela dificuldade de uma disciplina. Define a proporção de blocos que ela recebe no ciclo.
_Avoid_: Relevância, importância

**Disponibilidade**:
Minutos que o usuário pode estudar em cada dia da semana dentro de um plano.
_Avoid_: Carga horária, agenda

**Ciclo**:
Sequência ordenada de blocos de um plano, independente de datas. O estudo continua sempre do próximo bloco pendente.
_Avoid_: Cronograma, grade

**Volta**:
Rodada completa do ciclo, com os blocos que cabem em uma semana de disponibilidade repartidos pela prioridade. Ao terminar, começa uma nova volta.
_Avoid_: Rodada, iteração, semana

**Bloco**:
Unidade planejada do ciclo: uma disciplina e uma duração. Ao ser aberto, sugere o próximo tópico pendente da disciplina.
_Avoid_: Atividade, item, tarefa

**Período de questões**:
Sugestão da previsão para ocupar a sobra de um dia (10 minutos ou mais) em que o próximo bloco não cabe, com questões da disciplina desse bloco. Não faz parte do ciclo.
_Avoid_: Bloco de questões, tapa-buraco

**Previsão**:
Distribuição dos blocos pendentes e das revisões pelos próximos dias, conforme a disponibilidade.
_Avoid_: Agenda, calendário

## Execução

**Exportação**:
Arquivo JSON com todos os dados do usuário, inclusive sessões e revisões, usado para backup e restauração.
_Avoid_: Backup, export, modelo

**Sessão de estudo**:
Tempo realmente estudado, com tipo, data, disciplina e tópico opcional. Nunca é inferida a partir de um bloco.
_Avoid_: Estudo, registro, atividade

**Cronômetro**:
Medição em andamento de uma sessão de estudo, única por usuário e retomável em outro dispositivo.
_Avoid_: Timer, relógio

**Conclusão de tópico**:
Momento em que o usuário marca um tópico como concluído. É o evento de origem das revisões; reabrir e concluir de novo gera uma nova conclusão.
_Avoid_: Finalização, término

**Revisão**:
Retorno agendado a um tópico, após um intervalo contado a partir de uma conclusão de tópico. Está pendente, concluída ou dispensada.
_Avoid_: Repetição, revisita

**Sequência de estudos**:
Quantidade de dias seguidos, no fuso do usuário, com ao menos uma sessão de estudo.
_Avoid_: Streak, ofensiva
