import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCANNED = new Set(['.ts', '.js', '.html', '.css', '.svg', '.txt', '.md', '.json']);

/** Every text file in the given folders, recursively. */
const files = (...folders: string[]) =>
  folders.flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && SCANNED.has(extname(entry.name)))
      .map((entry) => join(entry.parentPath, entry.name)),
  );

/** Invisible characters that can hide or reorder code: controls, zero-widths and bidi marks. */
const isHidden = (code: number) =>
  (code < 0x20 && ![0x09, 0x0a, 0x0d].includes(code)) ||
  (code >= 0x200b && code <= 0x200f) ||
  (code >= 0x202a && code <= 0x202e) ||
  (code >= 0x2066 && code <= 0x2069) ||
  code === 0xfeff;

describe('source files', () => {
  it('contain no invisible or bidirectional control characters (Trojan Source)', () => {
    const found = [];
    for (const file of files('src', 'web', 'scripts', 'public', 'test')) {
      const text = readFileSync(file, 'utf8');
      for (const char of text) {
        const code = char.codePointAt(0) as number;
        if (isHidden(code)) found.push(`${file}: U+${code.toString(16).toUpperCase()}`);
      }
    }
    assert.deepEqual(found, []);
  });
});
