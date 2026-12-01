import { build } from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';

async function compile(): Promise<void> {
  await mkdir('dist/src', { recursive: true });
  await Promise.all([
    build({ entryPoints: ['electron/main.ts', 'electron/preload.ts'], bundle: true, platform: 'node', format: 'cjs', external: ['electron'], outdir: 'dist/electron', outExtension: { '.js': '.cjs' }, target: 'node22', sourcemap: true }),
    build({ entryPoints: ['src/renderer.ts'], bundle: true, platform: 'browser', format: 'iife', outfile: 'dist/src/renderer.js', target: 'chrome138', sourcemap: true }),
    cp('src/index.html', 'dist/src/index.html'),
    cp('src/styles.css', 'dist/src/styles.css'),
    cp('src/assets', 'dist/src/assets', { recursive: true })
  ]);
  console.log('TypeScript compiled into dist/.');
}

compile().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
