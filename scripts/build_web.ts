import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { compile } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import * as esbuild from 'esbuild';

async function buildWeb() {
  const root = process.cwd();
  const outDir = path.join(root, 'dist', 'web');
  const assetsDir = path.join(outDir, 'assets');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(assetsDir, { recursive: true });

  // 1. Bundle React + TypeScript with esbuild (CSS compiled separately by Tailwind v4)
  await esbuild.build({
    entryPoints: [path.join(root, 'frontend', 'main.tsx')],
    bundle: true,
    minify: true,
    sourcemap: true,
    format: 'esm',
    target: ['es2022'],
    jsx: 'automatic',
    outfile: path.join(assetsDir, 'app.js'),
    define: {
      'import.meta.env.VITE_FIREBASE_API_KEY': JSON.stringify(process.env.VITE_FIREBASE_API_KEY || ''),
      'import.meta.env.VITE_FIREBASE_AUTH_DOMAIN': JSON.stringify(process.env.VITE_FIREBASE_AUTH_DOMAIN || ''),
      'import.meta.env.VITE_FIREBASE_PROJECT_ID': JSON.stringify(process.env.VITE_FIREBASE_PROJECT_ID || ''),
      'import.meta.env.VITE_FIREBASE_APP_ID': JSON.stringify(process.env.VITE_FIREBASE_APP_ID || ''),
    },
    plugins: [
      {
        name: 'ignore-css',
        setup(build) {
          build.onResolve({ filter: /\.css$/ }, (args) => ({
            path: args.path,
            namespace: 'ignore-css',
          }));
          build.onLoad({ filter: /.*/, namespace: 'ignore-css' }, () => ({
            contents: '',
            loader: 'js',
          }));
        },
      },
    ],
  });

  // 2. Compile Tailwind CSS v4
  const cssInputPath = path.join(root, 'frontend', 'index.css');
  const cssInput = fs.readFileSync(cssInputPath, 'utf-8');
  const compiler = await compile(cssInput, {
    base: path.dirname(cssInputPath),
    onDependency: () => {},
  });

  const scanner = new Scanner({
    sources: [
      { base: path.join(root, 'frontend'), pattern: '**/*.{ts,tsx}', negated: false },
      { base: root, pattern: 'index.html', negated: false },
    ],
  });
  const candidates = scanner.scan();
  const builtCss = compiler.build(candidates);
  fs.writeFileSync(path.join(assetsDir, 'app.css'), builtCss, 'utf-8');

  // 3. Copy static public/ assets (e.g. genie-logo.png)
  const publicDir = path.join(root, 'public');
  if (fs.existsSync(publicDir)) {
    fs.cpSync(publicDir, outDir, { recursive: true });
  }

  // 4. Emit production index.html
  const rawHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf-8');
  const prodHtml = rawHtml
    .replace(
      '<script type="module" src="/frontend/main.tsx"></script>',
      '<link rel="stylesheet" href="/assets/app.css" />\n    <script type="module" src="/assets/app.js"></script>'
    );
  fs.writeFileSync(path.join(outDir, 'index.html'), prodHtml, 'utf-8');

  console.log(
    `[build:web] Built dist/web (JS: ${(fs.statSync(path.join(assetsDir, 'app.js')).size / 1024).toFixed(1)} KB, CSS: ${(Buffer.byteLength(builtCss) / 1024).toFixed(1)} KB)`
  );
}

void buildWeb();
