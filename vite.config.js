import { defineConfig } from 'vite'; import preact from '@preact/preset-vite'; import { viteSingleFile } from 'vite-plugin-singlefile';
export default defineConfig(({ mode }) => ({ plugins: [preact(), ...(mode === 'arquivo' ? [viteSingleFile()] : [])], build: { minify: mode === 'arquivo' ? false : undefined, outDir: mode === 'arquivo' ? 'dist-arquivo' : 'dist' } }));
