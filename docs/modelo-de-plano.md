# Modelo de plano

Formato JSON aceito na importação de planos (`RF15`) e usado pelos modelos embutidos (`RF14`). Não é a [Exportação](exportacao-e-restauracao.md) (`RF12`), que é um backup completo com sessões e revisões.

## Formato

```json
{
  "schema_version": 1,
  "name": "ANPD 2026 – Cargo 4 (Tecnologia da Informação)",
  "exam_date": "2027-04-18",
  "subjects": [
    {
      "name": "Redes de Computadores e Computação em Nuvem",
      "weight": 3,
      "difficulty": 2,
      "topics": ["Modelo OSI", "TCP/IP", "DNS", "Computação em nuvem"]
    }
  ]
}
```

Os nomes das chaves ficam em inglês (`AGENTS.md`). Os textos de nome e tópico são livres.

## Regras de validação (`RN14`)

- `schema_version` obrigatório e igual a `1`.
- `name` obrigatório, de 1 a 200 caracteres.
- `exam_date` opcional: `null` ou data válida no formato `AAAA-MM-DD`. Data anterior a hoje gera aviso, não erro, porque o usuário pode estar estudando por editais anteriores enquanto aguarda o próximo.
- `subjects` com de 1 a 40 disciplinas. Nomes repetidos no mesmo plano são recusados, sem diferenciar maiúsculas.
- Chaves desconhecidas são ignoradas, sem erro.
- Cada disciplina tem `name` de 1 a 200 caracteres, `weight` inteiro de 1 a 5 e `difficulty` inteiro de 1 a 3.
- Cada disciplina tem `topics` com de 1 a 150 tópicos, cada um de 1 a 200 caracteres. Disciplina sem tópicos é recusada.
- Entrada aceita: texto colado ou arquivo `.json`, ambos com até 10 MB. A marcação de bloco de código (` ```json … ``` `) é removida antes da validação.
- Os erros são listados em português, por disciplina, antes de qualquer gravação. Aparecem os 20 primeiros e o total dos demais.
- Após a validação, aparece uma prévia com a quantidade de disciplinas e tópicos. A data da prova pode ser ajustada na prévia. O plano só é criado depois da confirmação.
- A criação grava plano, disciplinas e tópicos em uma única operação atômica e idempotente (ver `docs/02-especificacao-tecnica.md`).

## Prompt padrão para LLM externa (`RF15`)

A tela oferece este texto com o botão "Copiar prompt". Os campos entre colchetes são preenchidos pelo usuário na própria tela; campos vazios mantêm o marcador. O sistema não envia o prompt a nenhum serviço (`RN15`).

```text
Você é um especialista em organização de estudos para concursos públicos.

Vou te passar o conteúdo programático de um concurso. Converta-o em um plano de estudos no formato JSON descrito abaixo.

Concurso: [NOME DO CONCURSO]
Cargo: [CARGO]
Data da prova (AAAA-MM-DD, ou null se não houver): [DATA DA PROVA, se houver]

Regras:
1. Responda SOMENTE com o JSON, sem texto antes ou depois e sem comentários.
2. Cada disciplina do conteúdo programático vira um objeto em "subjects".
3. Cada item numerado do conteúdo programático vira um tópico em "topics", na mesma ordem do edital. Agrupe os subitens dentro do item principal.
4. Em "weight", dê um inteiro de 1 a 5 conforme a cobrança provável no concurso (5 = muito cobrado, 3 = cobrança média, 1 = pouco cobrado).
5. Use "difficulty": 2 em todas as disciplinas.
6. Use no máximo 40 disciplinas e 150 tópicos por disciplina. Cada disciplina precisa ter pelo menos um tópico.
7. Use exatamente estas chaves: schema_version, name, exam_date, subjects, name, weight, difficulty, topics.

Formato:
{
  "schema_version": 1,
  "name": "Concurso – Cargo",
  "exam_date": "AAAA-MM-DD ou null",
  "subjects": [
    { "name": "Nome da disciplina", "weight": 1, "difficulty": 2, "topics": ["Tópico 1", "Tópico 2"] }
  ]
}

Conteúdo programático:
[COLE AQUI O CONTEÚDO PROGRAMÁTICO]
```
