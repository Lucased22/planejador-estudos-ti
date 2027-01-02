const PATTERNS = [
  ['chave secreta do Supabase', /sb_secret_[A-Za-z0-9_-]{16,}/],
  ['token pessoal do Supabase', /sbp_[a-f0-9]{40}/],
  ['token do GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,})/],
  ['chave privada', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['chave da AWS', /\bAKIA[0-9A-Z]{16}\b/],
  ['URL de banco com senha', /postgres(?:ql)?:\/\/[^\s:/@'"]+:[^\s@'"]+@/],
];

function jwtRole(payload) {
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role;
  } catch {
    return undefined;
  }
}

/** Devolve apenas o tipo do segredo, nunca o valor. */
export function findSecrets(content) {
  const found = PATTERNS.filter(([, pattern]) => pattern.test(content)).map(([name]) => name);
  for (const [, payload] of content.matchAll(/eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g)) {
    if (jwtRole(payload) !== 'anon') {
      found.push('JWT com papel diferente de anon');
      break;
    }
  }
  return found;
}
