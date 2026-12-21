# Planejador de Estudos TI — Requisitos e regras

## Objetivo e escopo

Aplicação web pessoal para planejar e acompanhar estudos para concursos de TI. O mesmo usuário acessa seus dados em computadores diferentes e no navegador do celular. Nome de trabalho adotado para o projeto. O MVP não inclui banco de questões integrado, correção de respostas, mentoria ou leitura automática de PDF. O usuário pode registrar manualmente quantidade de questões e acertos obtidos em outras fontes.

## Requisitos funcionais

| ID | Requisito | Prioridade |
|---|---|---|
| RF01 | Identificar o usuário e recuperar sua sessão em outro dispositivo mediante acesso à mesma conta. | Essencial |
| RF02 | Criar, editar e arquivar planos com nome e data de prova opcional. Selecionar um plano ativo. | Essencial |
| RF03 | Cadastrar e editar disciplinas e tópicos por plano, incluindo peso de 1 a 5 e dificuldade de 1 a 3 por disciplina. | Essencial |
| RF04 | Informar minutos disponíveis por dia da semana e duração preferida dos blocos. | Essencial |
| RF05 | Gerar um ciclo ordenado proporcional às prioridades e uma previsão semanal conforme a disponibilidade. | Essencial |
| RF06 | Exibir a próxima atividade, sua disciplina, tópico, tipo e duração. Permitir reordenar ou pular blocos pendentes. | Essencial |
| RF07 | Registrar estudo manualmente ou com cronômetro que inicia, pausa e finaliza. Aceitar sessões parciais. | Essencial |
| RF08 | Classificar sessões como teoria, questões externas, revisão ou simulado e registrar questões respondidas e corretas opcionalmente. | Essencial |
| RF09 | Oferecer revisões após concluir um tópico, com intervalos iniciais de 1, 7 e 30 dias, editáveis. Listar, concluir, adiar e dispensar revisões. | Essencial |
| RF10 | Recalcular a previsão dos blocos pendentes quando a disponibilidade ou prioridade mudar, apresentando a nova previsão antes de confirmar. | Essencial |
| RF11 | Mostrar histórico de sessões e painel com tempo semanal, meta, distribuição por disciplina, acertos e revisões pendentes. | Essencial |
| RF12 | Permitir editar registros com correção dos totais e exportar os dados pessoais em JSON para cópia local. | Essencial |
| RF13 | Oferecer modelos editáveis de disciplinas de TI e colagem de listas de tópicos. | Posterior |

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
- RN02 — A disponibilidade é expressa em minutos inteiros de 0 a 1.440 por dia. Exigir ao menos um dia com tempo positivo para gerar o ciclo.
- RN03 — A prioridade inicial é peso multiplicado pela dificuldade. Distribuir blocos proporcionalmente, assegurando presença das disciplinas ativas ao longo do ciclo e evitando repetições consecutivas quando possível.
- RN04 — O ciclo guarda uma ordem independente das datas previstas. Se o usuário faltar, continua do próximo bloco pendente. A previsão usa a disponibilidade restante e informa quando o prazo da prova é insuficiente.
- RN05 — Minutos de revisão contam na capacidade diária. Revisões vencidas ficam visíveis e podem ser adiadas. Não criar uma segunda revisão do mesmo tópico, intervalo e evento de origem ao repetir a gravação.
- RN06 — Sessão parcial registra o tempo real. O usuário escolhe manter o restante pendente ou encerrar o bloco. Não contabilizar tempo planejado como tempo realizado.
- RN07 — Alterações no ciclo afetam apenas blocos pendentes. Arquivar um plano preserva sessões e revisões; exclusão definitiva exige ação explícita e confirmação.
- RN08 — Questões corretas devem ficar entre zero e o total respondido. Aproveitamento é a soma de acertos dividida pela soma de questões respondidas; sem respostas, exibir sem dados.
- RN09 — Um cronômetro ativo por usuário. Ao retomar em outro dispositivo, recuperar o estado salvo e permitir finalizar. Gravações repetidas não devem duplicar sessões.
- RN10 — Ao alterar prioridades, mostrar a distribuição proposta. Recomendações por desempenho, se adicionadas depois, devem considerar tamanho da amostra e depender de confirmação.

## Aceite mínimo

1. Criar um plano com três disciplinas e disponibilidade semanal, gerar o ciclo e abrir o próximo bloco.
2. Registrar 25 de 40 minutos, escolher o destino dos 15 restantes e conferir o histórico.
3. Agendar uma revisão, editar a disponibilidade e confirmar que a revisão permanece única.
4. Abrir a mesma conta no celular e conferir o plano e os estudos registrados no computador.
5. Arquivar o plano e verificar que o histórico continua consultável. Exportar os dados e validar uma restauração de teste.
