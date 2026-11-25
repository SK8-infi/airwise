/**
 * Builds the runnable JavaScript from the TypeScript sources with Node's own type stripper
 * (node:module): src/ becomes dist/ (the server) and web/ becomes public/js/ (the browser
 * modules). Types become whitespace, so the output keeps the source's line and column numbers;
 * the sources use only erasable syntax, so nothing else changes. tsc only type-checks
 * (npm run typecheck); there is no bundler.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TARGETS = [
  ['src', 'dist'],
  ['web', 'public/js'],
];

/** Relative imports of .ts files become imports of the .js files built beside them. */
const toJsImports = (code) =>
  code.replace(/((?:from |import\()\s*['"])(\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1$2.js$3');

for (const [from, to] of TARGETS) {
  rmSync(join(ROOT, to), { recursive: true, force: true });
  const sources = readdirSync(join(ROOT, from), { recursive: true }).filter((file) =>
    file.endsWith('.ts'),
  );
  for (const file of sources) {
    const code = readFileSync(join(ROOT, from, file), 'utf8');
    const target = join(ROOT, to, file.replace(/\.ts$/, '.js'));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, toJsImports(stripTypeScriptTypes(code, { mode: 'strip' })));
  }
  console.log(`built ${sources.length} modules: ${from}/ → ${relative(ROOT, join(ROOT, to))}/`);
}
