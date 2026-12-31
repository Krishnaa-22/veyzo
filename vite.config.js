import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/* The built page is a plain script, not a "module", so dist/index.html also opens with a double-click. */
const openByDoubleClick = {
  name: 'open-by-double-click',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) =>
      html
        .replace(/<script type="module" crossorigin/g, '<script defer')
        .replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"'),
  },
};

/* Where the database is, for the pages in functions/. Both values are public: they are in the app itself too. */
const siteFile = {
  name: 'site-file',
  apply: 'build',
  generateBundle() {
    const env = loadEnv('production', process.cwd(), 'VITE_');
    const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
    if (key.startsWith('sb_publishable_'))
      this.emitFile({ type: 'asset', fileName: 'site.json', source: JSON.stringify({ url: env.VITE_SUPABASE_URL, key }) });
  },
};

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), openByDoubleClick, siteFile],
  build: {
    modulePreload: false,
    assetsInlineLimit: 20000,
    rolldownOptions: { output: { format: 'iife' } },
  },
});
