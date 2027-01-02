export interface PlanModelPromptFields {
  exam: string;
  role: string;
  examDate: string;
  syllabus: string;
}

const PROMPT = `Você é um especialista em organização de estudos para concursos públicos.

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
[COLE AQUI O CONTEÚDO PROGRAMÁTICO]`;

export function buildPlanModelPrompt(fields: PlanModelPromptFields): string {
  const values: Record<string, string> = {
    '[NOME DO CONCURSO]': fields.exam,
    '[CARGO]': fields.role,
    '[DATA DA PROVA, se houver]': fields.examDate,
    '[COLE AQUI O CONTEÚDO PROGRAMÁTICO]': fields.syllabus,
  };
  return PROMPT.replace(/\[[A-ZÇÚ][^\]]*\]/g, (marker) => values[marker]?.trim() || marker);
}
