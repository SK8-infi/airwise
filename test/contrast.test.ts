/**
 * Checks the colour tokens in public/css/tokens.css arithmetically, in both colour schemes. jsdom cannot
 * render, so axe cannot measure contrast there; this test covers it for every token pair the
 * interface uses. Text needs 7:1 (WCAG 1.4.6, AAA); control edges, focus rings and the AQI
 * bars need 3:1 against their background (WCAG 1.4.11).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const CSS = readFileSync(new URL('../public/css/tokens.css', import.meta.url), 'utf8');
const BANDS = ['good', 'moderate', 'sensitive', 'unhealthy', 'very', 'hazardous'];

/** The hex colour tokens declared in the first `:root` block after `from`. */
function tokens(from: string): Record<string, string> {
  const start = CSS.indexOf(':root {', CSS.indexOf(from));
  const block = CSS.slice(start, CSS.indexOf('}', start));
  return Object.fromEntries(
    block
      .split('\n')
      .map((line) => line.trim().split(': '))
      .filter(([name, value]) => name?.startsWith('--') && /^#[0-9a-f]{6};$/.test(value ?? ''))
      .map(([name, value]) => [name.slice(2), value.slice(0, 7)]),
  );
}

const LIGHT = tokens('');
const DARK = { ...LIGHT, ...tokens('@media (prefers-color-scheme: dark)') };

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const TEXT_PAIRS = [
  ...['ink', 'muted', 'primary', 'danger'].flatMap((fg) => ['card', 'page'].map((bg) => [fg, bg])),
  ['ink', 'sky-top'],
  ['muted', 'sky-top'],
  ['ink', 'primary-soft'],
  ['muted', 'primary-soft'],
  ['primary-hover', 'primary-soft'],
  ['primary-ink', 'primary'],
  ['primary-ink', 'primary-hover'],
  ['danger', 'danger-soft'],
  ...BANDS.map((band) => ['ink', `${band}-bg`]),
];
const EDGE_PAIRS = [
  ['control', 'card'],
  ['control', 'page'],
  ['focus', 'card'],
  ['focus', 'page'],
  ...BANDS.map((band) => [`${band}-edge`, 'card']),
];

for (const [scheme, palette] of [
  ['light', LIGHT],
  ['dark', DARK],
] as const) {
  describe(`${scheme} colour scheme`, () => {
    it('gives all text at least 7:1 contrast (AAA)', () => {
      for (const [fg, bg] of TEXT_PAIRS) {
        const ratio = contrast(palette[fg as string] as string, palette[bg as string] as string);
        assert.ok(ratio >= 7, `${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
      }
    });

    it('gives control edges, focus rings and AQI bars at least 3:1', () => {
      for (const [fg, bg] of EDGE_PAIRS) {
        const ratio = contrast(palette[fg as string] as string, palette[bg as string] as string);
        assert.ok(ratio >= 3, `${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
      }
    });
  });
}

describe('contrast arithmetic', () => {
  it('matches known WCAG ratios', () => {
    assert.equal(contrast('#000000', '#ffffff').toFixed(1), '21.0');
    assert.equal(contrast('#777777', '#ffffff').toFixed(2), '4.48');
    assert.equal(Object.keys(LIGHT).length, Object.keys(DARK).length);
  });
});
