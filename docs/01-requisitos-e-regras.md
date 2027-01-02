# Planejador de Estudos TI — Requisitos e regras

## Objetivo e escopo

Aplicação web pessoal para planejar e acompanhar estudos para concursos de TI. O mesmo usuário acessa seus dados em computadores diferentes e no navegador do celular. Nome de trabalho adotado para o projeto. O MVP não inclui banco de questões integrado, correção de respostas, mentoria ou leitura automática de PDF. O usuário pode registrar manualmente quantidade de questões e acertos obtidos em outras fontes.

## Requisitos funcionais

| ID | Requisito | Prioridade |
|---|---|---|
| RF01 | Identificar o usuário por e-mail e senha e recuperar sua sessão em outro dispositivo mediante acesso à mesma conta. O fuso horário é definido por usuário. | Essencial |
| RF02 | Criar, editar e arquivar planos com nome e data de prova opcional. Selecionar um plano ativo. | Essencial |
| RF03 | Cadastrar e editar disciplinas e tópicos por plano, incluindo peso de 1 a 5 (1 pouco cobrado, 3 cobrança média, 5 muito cobrado) e dificuldade de 1 a 3 (1 tenho boa base, 2 base parcial, 3 pouca ou nenhuma base) por disciplina. Disciplina pode ficar sem tópicos no cadastro manual. Marcar tópicos como concluídos ou dispensados. | Essencial |
| RF04 | Informar minutos disponíveis por dia da semana, uma duração de bloco por plano (de 15 a 240 minutos) e uma duração de revisão (de 10 a 120 minutos). | Essencial |
| RF05 | Gerar um ciclo ordenado proporcional às prioridades e uma previsão semanal conforme a disponibilidade. | Essencial |
| RF06 | Exibir a próxima atividade, sua disciplina, tópico, tipo e duração. Permitir reordenar ou pular blocos pendentes. | Essencial |
| RF07 | Registrar estudo manualmente ou com cronômetro que inicia, pausa e finaliza. Aceitar sessões parciais. | Essencial |
| RF08 | Classificar sessões como teoria, questões externas, revisão ou simulado e registrar questões respondidas e corretas opcionalmente. | Essencial |
| RF09 | Oferecer revisões após concluir um tópico, com intervalos iniciais de 1, 7 e 30 dias, editáveis. Listar, concluir, adiar e dispensar revisões. | Essencial |
| RF10 | Recalcular a previsão dos blocos pendentes quando a disponibilidade ou prioridade mudar, apresentando a nova previsão antes de confirmar. | Essencial |
| RF11 | Mostrar histórico de sessões e painel com tempo semanal, meta semanal igual à disponibilidade, distribuição por disciplina, aproveitamento por disciplina, revisões pendentes e sequência de estudos. A semana começa na segunda-feira. | Essencial |
| RF12 | Permitir editar e apagar sessões com correção dos totais, exportar todos os dados pessoais em JSON e restaurar uma exportação como planos novos. | Essencial |
| RF13 | Permitir editar disciplinas e tópicos na prévia dos modelos e oferecer colagem de listas de tópicos. | Posterior |
| RF14 | Oferecer, na criação de plano, os Modelos de plano embutidos do catálogo (`docs/editais/catalogo-modelos-ti.md`), incluindo o edital ANPD 2026, Cargo 4 (`docs/editais/anpd-2026-cargo-4.md`), com disciplinas, tópicos e data da prova preenchidos, indicando a situação de cada modelo e avisando quando for pré-edital. Passa pela mesma validação e prévia do RF15. | Essencial |
| RF15 | Criar plano por importação de Modelo de plano em JSON, colado ou enviado como arquivo `.json`, com validação estrita, lista de erros em português, prévia e confirmação. Oferecer o prompt padrão para copiar e usar em LLM externa, com campos para concurso, cargo, data da prova e conteúdo programático (formato em `docs/modelo-de-plano.md`). | Essencial |

## Requisitos não funcionais

| ID | Requisito verificável |
|---|---|
| RNF01 | Interface responsiva em navegador moderno, utilizável a partir de 360 px de largura e por teclado. |
| RNF02 | Operação no plano gratuito dos serviços escolhidos, dentro das cotas vigentes, sem dependência de serviços pagos. |
| RNF03 | Meta de usabilidade de criar um plano e registrar o primeiro estudo em até 5 minutos com disciplinas já informadas. |
| RNF04 | Dados persistidos na nuvem e disponíveis em outra sessão após recarregar. Informar falhas de gravação e permitir tentar novamente. |
| RNF05 | Separar regras de planejamento da interface e cobri-las com testes automatizados. |
| RNF06 | Exibir datas em português e respeitar o fuso escolhido pelo usuário para dias de estudo. |
| RNF07 | Somente o proprietário deve visualizar e alterar seus planos e sessões. |
| RNF08 | Documentar exportação e restauração e testar a recuperação de uma cópia antes do uso regular. |
| RNF09 | Não ativar planos ou complementos pagos automaticamente. Em caso de limite gratuito, informar a indisponibilidade e preservar os dados. |

## Regras de negócio

- RN01 — Cada plano pertence a um usuário. Disciplinas e tópicos pertencem ao plano; o histórico deve manter sua associação ao plano original.
- RN17 — Cada usuário tem no máximo um plano ativo, escolhido entre os não arquivados. Criar um plano o torna ativo apenas quando não há outro ativo. Arquivar o plano ativo deixa o usuário sem plano ativo até escolher outro. O nome tem até 200 caracteres e data da prova anterior a hoje gera apenas aviso.
- RN18 — No cadastro manual, nomes de disciplinas e tópicos têm até 200 caracteres e o nome da disciplina é único no plano, sem diferenciar maiúsculas. Tópicos seguem a ordem de cadastro e começam pendentes; um tópico concluído ou dispensado precisa ser reaberto antes de mudar de estado. Desativar uma disciplina preserva seus tópicos.
- RN02 — A disponibilidade é expressa em minutos inteiros de 0 a 1.440 por dia. Exigir ao menos um dia com tempo positivo para gerar o ciclo. Duração de bloco de 15 a 240 minutos e de revisão de 10 a 120 minutos.
- RN03 — A prioridade inicial é peso multiplicado pela dificuldade. Distribuir blocos proporcionalmente, com ao menos um bloco por disciplina ativa e sobras pelo método do maior resto. Ordenar a volta por rodízio ponderado suave, desempatando pela ordem de cadastro, evitando repetições consecutivas quando possível. A mesma entrada gera sempre o mesmo ciclo. Com uma única disciplina ativa, repetições seguidas são aceitas.
- RN19 — A volta tem o total de minutos semanais dividido pela duração do bloco, arredondado para baixo, com no mínimo um bloco por disciplina ativa. Disciplinas cuja cota proporcional ficaria abaixo de um bloco recebem um, e os demais blocos são repartidos entre as outras. Empates no maior resto seguem a ordem de cadastro. As durações sugeridas são 50 minutos por bloco e 30 por revisão.
- RN04 — O ciclo guarda uma ordem independente das datas previstas. Se o usuário faltar, continua do próximo bloco pendente. Cada volta tem os blocos que cabem na disponibilidade semanal, com ao menos um por disciplina ativa, e uma nova volta é gerada ao concluir a anterior. Pular um bloco o move para o fim da volta. A previsão não divide blocos entre dias e informa quando o prazo da prova é insuficiente, isto é, quando não comporta ao menos um bloco por tópico pendente de cada disciplina.
- RN20 — O próximo bloco é o primeiro pendente da volta e sugere o primeiro tópico pendente da disciplina. O tipo sugerido é teoria; quando nenhum tópico está pendente e ao menos um foi concluído, é questões externas. Terminada a volta, a seguinte é gerada automaticamente com a disponibilidade e as disciplinas vigentes.
- RN21 — A previsão é do plano ativo, começa hoje, no fuso do usuário, mostra até 7 dias e, depois dos blocos pendentes, repete a volta que seria gerada em seguida. O aviso de dia curto considera o maior bloco previsto. O prazo vai até a véspera da prova, limitado a dez anos, e conta só disciplinas ativas; com a prova hoje ou no passado, não há aviso de prazo. Revisões vencidas e do dia entram antes dos blocos; a primeira do dia entra mesmo sem caber, e as demais que não couberem passam para o dia seguinte.
- RN22 — A sessão de estudo pertence a uma disciplina, tem tópico opcional, dura de 1 a 1440 minutos e não aceita data futura. Questões respondidas (1 a 10000) e corretas são informadas juntas ou omitidas. Só o próximo bloco pendente pode ser vinculado, com a mesma disciplina. Uma sessão com duração igual ou maior que a do bloco o conclui; em sessão parcial, o usuário escolhe manter o restante no mesmo bloco ou encerrá-lo. Na edição, a disciplina e o vínculo com o bloco são mantidos; apagar exige confirmação.
- RN23 — O cronômetro mede o próximo bloco. O tempo medido conta minutos completos, com mínimo de 1, e pode ser corrigido ao finalizar. A data sugerida é a do início, no fuso do usuário. Finalizar pausa o cronômetro e abre a confirmação da sessão. O cronômetro pode ser descartado com confirmação. Se o bloco for reordenado durante a medição, volta a ser o próximo ao finalizar; se já não estiver pendente, a sessão é gravada sem vínculo.
- RN24 — Cada plano tem de 1 a 10 intervalos de revisão distintos, de 1 a 365 dias; alterá-los vale só para conclusões futuras. Adiar exige uma data posterior a hoje e ao vencimento atual. Ao concluir uma revisão, disciplina e tipo da sessão são fixos; o tópico sugerido é o da revisão e a duração sugerida é a do plano. Editar ou apagar essa sessão não altera a revisão. Tópicos concluídos antes da existência das revisões não as recebem retroativamente.
- RN25 — O recálculo mantém a quantidade e a duração dos blocos da volta atual, desconta os blocos já concluídos e não altera sessões. Se faltarem vagas, têm preferência as disciplinas sem nenhum bloco na volta, e as demais esperam a próxima. A duração usada é a do maior bloco da volta. Blocos pendentes ligados a uma sessão ou ao cronômetro são preservados. A mudança é salva sem prévia quando não altera a prioridade de uma disciplina ativa, não há blocos a substituir ou nenhuma disciplina ficaria ativa. Cadastrar uma disciplina nova só afeta a próxima volta. Ao editar a disponibilidade, a nova previsão aparece antes de salvar.
- RN26 — O painel, inclusive a sequência de estudos, mostra o plano ativo e conta apenas sessões registradas até hoje, no fuso do usuário. Sem disponibilidade, não há meta. A distribuição do tempo por disciplina e por tipo cobre a semana atual ou todo o período. O aproveitamento cobre todo o período, do pior para o melhor, com as disciplinas sem dados no fim e empates pela ordem de cadastro. Revisões pendentes incluem as vencidas, que são as anteriores a hoje. A sequência de estudos continua valendo a partir de ontem enquanto hoje não tiver sessão.
- RN27 — Arquivar pede confirmação e é definitivo. O plano arquivado fica somente para consulta de sessões, revisões pendentes, disciplinas e tópicos. Um plano com cronômetro em andamento só pode ser arquivado depois de finalizá-lo ou descartá-lo. A exclusão definitiva exige o nome exato do plano, diferenciando maiúsculas e espaços.
- RN28 — A exportação reúne todos os planos, inclusive arquivados, com disciplinas, tópicos, disponibilidade, blocos, sessões, intervalos, conclusões e revisões, além do fuso do perfil. O cronômetro em andamento fica de fora. A restauração aceita arquivos de até 20 MB, mostra uma prévia e grava tudo ou nada. Planos arquivados continuam arquivados. Se a conta não tiver plano ativo, assume o que estava ativo na exportação ou, na falta dele, o primeiro não arquivado. O fuso do perfil não é alterado.
- RN05 — Minutos de revisão contam na capacidade diária, com duração padrão de 30 minutos editável por plano. Revisões vencidas ficam visíveis e podem ser adiadas; adiar muda só aquela revisão, e os intervalos seguintes continuam contados da conclusão do tópico. Concluir uma revisão abre o registro de uma sessão do tipo revisão. Reabrir um tópico dispensa suas revisões pendentes; concluí-lo de novo gera novas revisões. Não criar uma segunda revisão do mesmo tópico, intervalo e evento de origem ao repetir a gravação.
- RN11 — Quando o próximo bloco não cabe na sobra de um dia e a sobra é de 10 minutos ou mais, a previsão sugere um período de questões da disciplina desse bloco. O período de questões não pertence ao ciclo e não o avança.
- RN12 — Mudar prioridade ou ativar e desativar disciplinas refaz os blocos pendentes da volta atual após confirmação. Mudar a disponibilidade recalcula apenas a previsão; o novo tamanho de volta vale a partir da próxima volta.
- RN13 — Ao finalizar um cronômetro com mais que o dobro da duração do bloco ou mais de 4 horas, pedir confirmação do tempo real antes de gravar.
- RN14 — O Modelo de plano é validado de forma estrita antes da criação: versão do formato obrigatória, nome de até 200 caracteres, data da prova opcional, de 1 a 40 disciplinas com peso inteiro de 1 a 5 e dificuldade inteira de 1 a 3, e de 1 a 150 tópicos por disciplina, cada um de até 200 caracteres. Disciplina sem tópicos e nome de disciplina repetido, sem diferenciar maiúsculas, são recusados. Data da prova anterior a hoje gera aviso. Chaves desconhecidas são ignoradas. Texto colado e arquivo têm o mesmo limite de 10 MB. Os erros aparecem em português: até 20 por vez, seguidos do total restante. A marcação de bloco de código é aceita e removida. Nada é gravado sem prévia e confirmação; a data da prova pode ser ajustada na prévia. A criação grava plano, disciplinas e tópicos de forma atômica e idempotente (`RN05`, `RN09`).
- RN15 — O sistema não chama serviços de IA nem lê PDF. Oferece um texto de prompt para copiar e importa somente o JSON colado ou enviado (`docs/adr/0002-importacao-por-llm-externa.md`).
- RN16 — O Modelo de plano é formato de importação e não substitui a Exportação (`RF12`), que inclui sessões e revisões.
- RN06 — Sessão parcial registra o tempo real. Encerrar o cronômetro antes da duração do bloco exige confirmação. O usuário escolhe manter o restante pendente, como próximo bloco com a duração que falta, ou encerrar o bloco. Não contabilizar tempo planejado como tempo realizado. Sessões sem bloco contam no histórico, mas não avançam o ciclo.
- RN07 — Alterações no ciclo afetam apenas blocos pendentes. Editar ou apagar uma sessão não altera o bloco vinculado. Arquivar um plano preserva sessões e revisões; exclusão definitiva só vale para planos arquivados, exige digitar o nome do plano e apaga em cascata o que pertence a ele. Restaurar uma exportação nunca sobrescreve dados existentes.
- RN08 — Questões corretas devem ficar entre zero e o total respondido. Aproveitamento é a soma de acertos dividida pela soma de questões respondidas; sem respostas, exibir sem dados. No painel, disciplinas com menos de 20 questões respondidas aparecem como sem dados.
- RN09 — Um cronômetro ativo por usuário. Ao retomar em outro dispositivo, recuperar o estado salvo e permitir finalizar. Gravações repetidas não devem duplicar sessões.
- RN10 — Ao alterar prioridades, mostrar a distribuição proposta. Recomendações por desempenho, se adicionadas depois, devem considerar tamanho da amostra e depender de confirmação.

## Aceite mínimo

1. Criar um plano com três disciplinas e disponibilidade semanal, gerar o ciclo e abrir o próximo bloco.
2. Registrar 25 de 40 minutos, escolher o destino dos 15 restantes e conferir o histórico.
3. Agendar uma revisão, editar a disponibilidade e confirmar que a revisão permanece única.
4. Abrir a mesma conta no celular e conferir o plano e os estudos registrados no computador.
5. Arquivar o plano e verificar que o histórico continua consultável. Exportar os dados e validar uma restauração de teste.
