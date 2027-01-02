# Modelos de concursos de TI

Catálogo de modelos oferecidos na criação de Planos (`RF14`). Pesquisa e revisão em 29/12/2026.

## Modelos disponíveis como arquivos

| Concurso | Modelo | Situação |
|---|---|---|
| ANPD | [Cargo 4](modelos/anpd-2026-cargo-4.json) | Referência já documentada no projeto |
| Banco Central | [Auditor — Inteligência de Dados](modelos/bcb-auditor-2026-dados.json) | Edital de 2026, prova prevista para 11/04/2027 |
| Banco Central | [Auditor — Segurança Cibernética](modelos/bcb-auditor-2026-ciberseguranca.json) | Edital de 2026, prova prevista para 11/04/2027 |
| BNB | [Desenvolvimento](modelos/bnb-2027-pre-edital-desenvolvimento.json) | Pré-edital, cenário baseado no perfil de 2022 |
| BNB | [Infraestrutura](modelos/bnb-2027-pre-edital-infraestrutura.json) | Pré-edital, cenário baseado no perfil de 2022 |
| TJAM | [Analista de Sistemas](modelos/tjam-2027-pre-edital-analista-sistemas.json) | Pré-edital, cenário baseado no cargo de 2019 |

Os arquivos JSON seguem o formato de [Modelo de plano](../modelo-de-plano.md). A [lista de modelos](../../src/modules/plans/models/built-in-plan-models.ts) disponibiliza os dados e a situação de cada modelo para o módulo de Planos. A tela "Novo Plano" mostra esses modelos, que passam pela mesma validação e prévia da importação.

## Banco Central

O [edital de Auditor de 2026](https://www.bcb.gov.br/content/acessoinformacao/concurso_2026/Edital-auditor_bcb-2026.pdf) prevê provas em 11/04/2027. Consulte a [página da FGV](https://conhecimento.fgv.br/concursos/bcb26/auditor) para retificações e cronograma. A referência ao ano de 2027 indica a previsão da prova.

Foram selecionados os perfis 3 e 4, diretamente relacionados a dados e segurança. Os conhecimentos gerais aparecem nos dois arquivos. Os tópicos são uma organização resumida para estudo. Consulte o Anexo I do edital para o conteúdo integral e a legislação aplicável.

Para converter a pontuação por disciplina em peso de planejamento de 1 a 5, foi usada a escala 10 → 5, 8 → 4 e 6 → 3. A dificuldade inicial é 2 e pode ser editada. O peso do Modelo de plano não substitui a pontuação oficial do edital.

## Banco do Nordeste

O [BNB anunciou a contratação da FGV em 24/12/2026](https://www.bnb.gov.br/imprensa/noticias/-/asset_publisher/QGdgGhxvRtMv/content/banco-do-nordeste-anuncia-concurso-p%C3%BAblico-para-provimento-de-vagas-de-n%C3%ADveis-m%C3%A9dio-e-superior/44540). O anúncio inclui análise de sistemas e menciona expectativa de realização no primeiro semestre de 2027. O conteúdo programático e a data da prova ainda não foram divulgados nesse anúncio.

Os cenários usam como referência o [edital de 2022 do BNB](https://cdn.cebraspe.org.br/concursos/banco_do_nordeste_22/arquivos/ED_1_2022_BNB_ABERTURA.PDF), que distinguia desenvolvimento de sistemas e infraestrutura e segurança. A banca anunciada para o novo concurso é diferente. Os dois perfis são hipóteses de preparação e podem não corresponder à divisão de cargos de 2027.

Os pesos e dificuldades são sugestões de estudo. A data da prova permanece `null`. Quando sair o edital, comparar disciplinas, tópicos e pesos com o documento oficial antes de oferecer uma versão confirmada.

## Tribunal de Justiça do Amazonas

O modelo pré-edital usa o [edital de servidores do TJAM de 2019](https://cdn.cebraspe.org.br/concursos/tj_am_19_servidor/arquivos/ED_1_19_TJ_AM_2019_ABERTURA.PDF), cargo de Analista Judiciário, especialidade Analista de Sistemas. A [página do tribunal](https://www.tjam.jus.br/) deve ser acompanhada para novos atos.

Não foi confirmado neste levantamento um edital de 2027 com conteúdo programático para a especialidade. A data da prova permanece `null`. Os pesos são sugestões inspiradas na distribuição histórica. As normas institucionais e versões de ferramentas devem ser conferidas quando houver novo edital.

## Uso e manutenção

- Mostrar a situação de cada modelo na seleção, especialmente o aviso de pré-edital para BNB e TJAM.
- Validar os JSONs pelas regras de `RN14`. A prévia permite ajustar a data da prova; a edição de Disciplinas e Tópicos na prévia fica para depois do MVP (`RF13`).
- Disponibilidade e durações serão informadas pelo usuário quando o Ciclo for implementado. Os modelos não incluem Sessões, Revisões ou tempo realizado.
- Ao atualizar um modelo, manter Planos existentes e seu histórico. A nova versão deve valer para novas criações.
- Conferir retificações das fontes oficiais e atualizar data, tópicos e pesos com registro da origem. Para pré-editais, substituir as hipóteses pela versão oficial após a publicação.
