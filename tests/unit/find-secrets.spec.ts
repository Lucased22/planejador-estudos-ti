// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { findSecrets } from '../../scripts/find-secrets.mjs';

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (role: string) => `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ iss: 'supabase', role })}.assinatura123`;

describe('verificação de segredos no build (RNF07)', () => {
  it('aceita chaves públicas', () => {
    expect(findSecrets(`const a="${jwt('anon')}",b="sb_publishable_abcdefghijklmnop",c="sb_secret_";`)).toEqual([]);
  });

  it.each([
    jwt('service_role'),
    `sb_secret_${'a'.repeat(24)}`,
    `ghp_${'a'.repeat(36)}`,
    'postgresql://usuario:senha@host:5432/db',
    '-----BEGIN PRIVATE KEY-----',
  ])('detecta segredo sem expor o valor (%#)', (secret) => {
    const found = findSecrets(`x="${secret}"`);
    expect(found).toHaveLength(1);
    expect(found[0]).not.toContain(secret);
  });
});
