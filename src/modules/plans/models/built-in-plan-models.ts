import anpd from '../../../../docs/editais/modelos/anpd-2026-cargo-4.json'
import bcbDados from '../../../../docs/editais/modelos/bcb-auditor-2026-dados.json'
import bcbSeguranca from '../../../../docs/editais/modelos/bcb-auditor-2026-ciberseguranca.json'
import bnbDesenvolvimento from '../../../../docs/editais/modelos/bnb-2027-pre-edital-desenvolvimento.json'
import bnbInfraestrutura from '../../../../docs/editais/modelos/bnb-2027-pre-edital-infraestrutura.json'
import tjam from '../../../../docs/editais/modelos/tjam-2027-pre-edital-analista-sistemas.json'

export interface PlanModel {
  schema_version: number
  name: string
  exam_date: string | null
  subjects: {
    name: string
    weight: number
    difficulty: number
    topics: string[]
  }[]
}

export interface BuiltInPlanModel {
  id: string
  status: 'edital' | 'pre-edital'
  sourceUrl: string
  model: PlanModel
}

export const builtInPlanModels: BuiltInPlanModel[] = [
  {
    id: 'anpd-2026-cargo-4',
    status: 'edital',
    sourceUrl: 'https://cdn.cebraspe.org.br/concursos/ANPD_26/arquivos/FADDE4A9EB6170A9F36B0D8CB754C2BDA4DAC115D16022CF436ACE3E681DC242.html',
    model: anpd,
  },
  {
    id: 'bcb-auditor-2026-dados',
    status: 'edital',
    sourceUrl: 'https://conhecimento.fgv.br/concursos/bcb26/auditor',
    model: bcbDados,
  },
  {
    id: 'bcb-auditor-2026-ciberseguranca',
    status: 'edital',
    sourceUrl: 'https://conhecimento.fgv.br/concursos/bcb26/auditor',
    model: bcbSeguranca,
  },
  {
    id: 'bnb-2027-pre-edital-desenvolvimento',
    status: 'pre-edital',
    sourceUrl: 'https://www.bnb.gov.br/imprensa/noticias/-/asset_publisher/QGdgGhxvRtMv/content/banco-do-nordeste-anuncia-concurso-p%C3%BAblico-para-provimento-de-vagas-de-n%C3%ADveis-m%C3%A9dio-e-superior/44540',
    model: bnbDesenvolvimento,
  },
  {
    id: 'bnb-2027-pre-edital-infraestrutura',
    status: 'pre-edital',
    sourceUrl: 'https://www.bnb.gov.br/imprensa/noticias/-/asset_publisher/QGdgGhxvRtMv/content/banco-do-nordeste-anuncia-concurso-p%C3%BAblico-para-provimento-de-vagas-de-n%C3%ADveis-m%C3%A9dio-e-superior/44540',
    model: bnbInfraestrutura,
  },
  {
    id: 'tjam-2027-pre-edital-analista-sistemas',
    status: 'pre-edital',
    sourceUrl: 'https://cdn.cebraspe.org.br/concursos/tj_am_19_servidor/arquivos/ED_1_19_TJ_AM_2019_ABERTURA.PDF',
    model: tjam,
  },
]
