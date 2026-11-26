/**
 * Architecture and house rules, checked against the source itself so they cannot drift:
 * layered imports, a stated purpose for every module, documented exports, small files and
 * no unsafe browser or logging calls.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MAX_LINES = 250;
/** Longest test file and stylesheet, so each stays easy to read in one sitting. */
const MAX_TEST_LINES = 200;
const MAX_STYLESHEET_LINES = 300;

/** Every file with an extension in a folder, as [repo-relative path, source] pairs. */
const filesIn = (folder: string, extension: string): [string, string][] =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      return [relative(ROOT, path).split(sep).join('/'), readFileSync(path, 'utf8')];
    });

/** Every TypeScript module in a folder. */
const modules = (folder: string) => filesIn(folder, '.ts');
/** The number of lines in a file. */
const lineCount = (source: string) => source.split('\n').length;

const SERVER = modules('src');
const BROWSER = modules('web');
const ALL = [...SERVER, ...BROWSER];

/**
 * Which server layers each layer may import. Lower layers never import higher ones, so the
 * core, the air data and the planning logic can each be tested and changed on their own.
 */
const ALLOWED = {
  core: ['core'],
  air: ['core', 'air'],
  plan: ['core', 'air', 'plan'],
  http: ['core', 'plan', 'http'],
};

/** The folder a module sits in under src/: its layer ("src" for the composition root). */
const layerOf = (path: string) => path.split('/').at(-2);

/** Relative specifiers of a module's value imports (type-only imports vanish at build). */
const importsOf = (source: string) =>
  [...source.matchAll(/^import (?!type )[^;]* from '(\.[^']+)';$/gm)].map(([, spec]) => spec);

describe('architecture', () => {
  it('keeps server layers pointing downwards: core ← air ← plan ← http ← compose.ts', () => {
    const violations = [];
    for (const [path, source] of SERVER) {
      const layer = layerOf(path);
      if (layer === 'src') continue; // The composition root wires everything together.
      for (const spec of importsOf(source)) {
        const target = new URL(spec, `file:///${path}`).pathname.split('/').at(-2);
        if (!ALLOWED[layer as keyof typeof ALLOWED].includes(String(target)))
          violations.push(`${path} → ${spec}`);
      }
    }
    assert.deepEqual(violations, []);
  });

  it('never bundles server code into the browser (only types are shared)', () => {
    for (const [path, source] of BROWSER) {
      for (const spec of importsOf(source)) assert.match(spec, /^\.\/[\w-]+\.ts$/, path);
    }
  });
});

describe('house rules', () => {
  it('opens every module with a comment that states its purpose', () => {
    for (const [path, source] of ALL) assert.ok(source.startsWith('/**'), path);
  });

  it('documents every export', () => {
    for (const [path, source] of ALL) {
      const lines = source.split('\n');
      lines.forEach((line, index) => {
        if (!line.startsWith('export ')) return;
        const previous = lines.slice(0, index).findLast((text) => text.trim() !== '');
        assert.match(previous ?? '', /\*\/$/, `${path}:${index + 1} ${line}`);
      });
    }
  });

  it(`keeps every module under ${MAX_LINES} lines`, () => {
    for (const [path, source] of ALL) {
      assert.ok(lineCount(source) <= MAX_LINES, `${path} is too long`);
    }
  });

  it(`keeps tests under ${MAX_TEST_LINES} lines and stylesheets under ${MAX_STYLESHEET_LINES}`, () => {
    for (const [path, source] of modules('test')) {
      assert.ok(lineCount(source) <= MAX_TEST_LINES, `${path} is too long`);
    }
    for (const [path, source] of filesIn('public/css', '.css')) {
      assert.ok(lineCount(source) <= MAX_STYLESHEET_LINES, `${path} is too long`);
    }
  });

  it('never parses HTML strings in the browser or writes to the console directly', () => {
    for (const [path, source] of BROWSER) {
      assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, path);
    }
    for (const [path, source] of ALL) {
      if (path === 'src/core/log.ts') continue;
      assert.doesNotMatch(source, /console\./, path);
    }
  });
});

describe('page', () => {
  it('preloads every browser module, so none waits for another to be parsed', () => {
    const html = readFileSync(join(ROOT, 'public/index.html'), 'utf8');
    for (const [path] of BROWSER) {
      if (path.endsWith('/main.ts')) continue; // The entry point is the module script itself.
      assert.ok(
        html.includes(
          `<link rel="modulepreload" href="/js/${path.slice(4).replace(/.ts$/, '.js')}">`,
        ),
        path,
      );
    }
  });
});
