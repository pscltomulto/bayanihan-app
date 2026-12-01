import { describe, expect, test } from 'vitest';
import tokensCss from '@/styles/tokens.css?raw';
import appCss from '@/styles/app.css?raw';
import { u0Tokens } from '../../e2e/fixtures/u0-tokens';

const normalize = (value: string) =>
  value
    .replace(/\s+/g, '')
    .replace(/(^|[,(])\.(\d)/g, '$10.$2')
    .toLowerCase();

function declarations(block: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    found.set(match[1] as string, normalize(match[2] as string));
  }
  return found;
}

function blockAfter(css: string, opener: RegExp): string {
  const start = css.search(opener);
  if (start === -1) return '';
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1);
  }
  return '';
}

const darkBlock = blockAfter(tokensCss, /@media\s*\(prefers-color-scheme:\s*dark\)/);
const lightBlock = blockAfter(tokensCss.replace(darkBlock, ''), /:root\s*\{/);
const light = declarations(lightBlock);
const dark = declarations(darkBlock);

describe('U0 colour tokens', () => {
  test.each(Object.entries(u0Tokens))('%s has the u0 light and dark values', (name, value) => {
    expect(light.get(name)).toBe(normalize(value.light));
    expect(dark.get(name)).toBe(normalize(value.dark));
  });

  test('the dark values sit inside a :root rule', () => {
    expect(darkBlock).toMatch(/:root\s*\{/);
  });

  test('both colour schemes are declared', () => {
    expect(lightBlock).toMatch(/color-scheme:\s*light dark/);
  });
});

describe('type, focus and motion', () => {
  const sizes = [...appCss.matchAll(/--text-[\w]+\s*:\s*([^;]+);/g)].map((m) => m[1] as string);

  test('every type size is in rem and none is under 12 px', () => {
    expect(sizes.length).toBeGreaterThanOrEqual(6);
    for (const size of sizes) {
      expect(size).toMatch(/^[\d.]+rem$/);
      expect(parseFloat(size)).toBeGreaterThanOrEqual(0.75);
    }
  });

  test('the u0 type scale is mapped', () => {
    for (const rem of ['1.75rem', '1.375rem', '1.125rem', '1rem', '0.875rem', '0.75rem']) {
      expect(sizes).toContain(rem);
    }
  });

  test('a global focus ring uses the focus token', () => {
    const rule = blockAfter(appCss, /:focus-visible\s*\{/);
    expect(rule).toMatch(/outline:\s*3px solid var\(--focus\)/);
    expect(rule).toMatch(/outline-offset:\s*2px/);
  });

  test('motion is switched off under reduced motion', () => {
    const rule = blockAfter(appCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    expect(rule).toMatch(/transition-duration:\s*0\.01ms\s*!important/);
    expect(rule).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
  });

  test('the body font is self-hosted Plus Jakarta Sans', () => {
    expect(appCss).toMatch(/--font-sans:\s*'Plus Jakarta Sans Variable'/);
    expect(appCss).not.toMatch(/fonts\.googleapis|fonts\.gstatic|https?:\/\//);
  });
});
