import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findSecrets } from './find-secrets.mjs';

const root = process.argv[2] ?? 'dist';
const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
let total = 0;
for (const file of files) {
  const path = join(file.parentPath, file.name);
  const found = findSecrets(readFileSync(path, 'utf8'));
  if (file.name.startsWith('.env')) found.push('arquivo de ambiente');
  for (const kind of found) console.error(`${path}: ${kind}`);
  total += found.length;
}
if (!files.length || total) {
  console.error(total ? `${total} possível(is) segredo(s) em ${root}.` : `${root} está vazio.`);
  process.exit(1);
}
console.log(`Nenhum segredo encontrado em ${files.length} arquivo(s).`);
