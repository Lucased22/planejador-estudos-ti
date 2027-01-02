import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

function previewHeaders(supabaseUrl: string | undefined): Record<string, string> {
  const file = readFileSync(new URL('./public/_headers', import.meta.url), 'utf8');
  const headers: Record<string, string> = {};
  for (const line of file.split(/\r?\n/)) {
    const match = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(line);
    if (!match) continue;
    headers[match[1]] = supabaseUrl
      ? match[2].replace(/https:\/\/[a-z0-9]+\.supabase\.co/, new URL(supabaseUrl).origin)
      : match[2];
  }
  return headers;
}

export default defineConfig(({ mode, isPreview }) => ({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  preview: {
    headers: isPreview
      ? previewHeaders(process.env.VITE_SUPABASE_URL ?? loadEnv(mode, process.cwd()).VITE_SUPABASE_URL)
      : {},
  },
}));
