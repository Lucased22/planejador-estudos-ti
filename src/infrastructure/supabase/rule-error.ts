// Cota, regra de negócio e limite de frequência: o banco devolve uma mensagem pronta para o usuário.
const RULE_CODES = ['PT413', 'PT422', 'PT429'];

export const isRuleError = (error: { code?: string }) => RULE_CODES.includes(error.code ?? '');

export function failure(error: { code?: string; message: string }, fallback: string): Error {
  return new Error(isRuleError(error) && error.message ? error.message : fallback);
}
