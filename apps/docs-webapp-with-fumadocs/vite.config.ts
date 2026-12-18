import react from '@vitejs/plugin-react';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { fumadocsMdx } from 'fumadocs-mdx/vite';
import { nitro } from 'nitro/vite';

export default defineConfig(({ command }) => ({
  // Served on GitHub Pages at the custom domain https://docs.pgfsm.dev/ (see
  // public/CNAME), i.e. from the domain root, so no base-path prefix.
  base: '/',
  server: {
    port: 3000,
  },
  plugins: [
    fumadocsMdx(),
    tailwindcss(),
    tanstackStart({
      // Fully static prerender, no SPA shell: GitHub Pages can't rewrite
      // unknown routes to a shell anyway, and SPA mode's shell page is also
      // keyed at '/', which (with base '/') replaced the real homepage so no
      // root index.html was emitted.
      prerender: {
        enabled: true,
        crawlLinks: true,
      },

      pages: [
        {
          path: '/',
        },
        {
          path: '/docs',
        },
        {
          path: '/api/search',
        },
        {
          path: 'llms-full.txt',
        },
        {
          path: 'llms.txt',
        },
      ],
    }),
    react(),
    // please see https://tanstack.com/start/latest/docs/framework/react/guide/hosting#nitro for guides on hosting
    nitro({
      // Emit the static site into the repo root `docs/` folder (see
      // repository CLAUDE.md) instead of the default `.output/public`.
      // Build-only: nitro's dev-mode static-asset reader assumes a
      // `globalThis.__nitro_main__` that only exists in a built server entry,
      // so applying this override during `vite dev` 500s every request.
      ...(command === 'build' && {
        output: {
          publicDir: '../../docs',
        },
      }),
    }),
  ],
  resolve: {
    tsconfigPaths: true,
    alias: {
      tslib: 'tslib/tslib.es6.js',
    },
  },
}));
