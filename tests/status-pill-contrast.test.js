'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const CSS_PATH = path.join(ROOT, 'public/css/clinical-light.css');

function parseHex(hex) {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  assert.equal(full.length, 6, `Invalid hex color: ${hex}`);
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function relativeLuminance([r, g, b]) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(parseHex(hexA));
  const l2 = relativeLuminance(parseHex(hexB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractLastRuleColors(css, selectorSnippet) {
  const ruleRe = /([^{}]+)\{([^{}]+)\}/g;
  let match;
  let lastBody = null;
  while ((match = ruleRe.exec(css)) !== null) {
    if (match[1].includes(selectorSnippet)) {
      lastBody = match[2];
    }
  }
  assert.ok(lastBody, `Missing CSS rule containing selector: ${selectorSnippet}`);
  const bgMatch = lastBody.match(/background\s*:\s*(#[0-9a-fA-F]{3,6})/);
  const fgMatch = lastBody.match(/(?:^|[;\s])color\s*:\s*(#[0-9a-fA-F]{3,6})/);
  assert.ok(bgMatch, `Missing hex background in rule for: ${selectorSnippet}`);
  assert.ok(fgMatch, `Missing hex color in rule for: ${selectorSnippet}`);
  return { bg: bgMatch[1], fg: fgMatch[1] };
}

test('status pills (#dash, #errors) and gen6 raw-score badge (#acc) meet WCAG AA (>= 4.5:1) contrast', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');

  const targets = [
    { name: 'light gen6-raw-pill (#acc)', selector: 'html[data-theme="light"] .gen6-raw-pill' },
    { name: 'dark gen6-raw-pill (#acc)', selector: 'html[data-theme="dark"] .gen6-raw-pill' },
    { name: 'light .bdg.b1 / .bdg.ok', selector: 'html[data-theme="light"] .bdg.b1' },
    { name: 'light .bdg.b2 / .bdg.wr', selector: 'html[data-theme="light"] .bdg.b2' },
    { name: 'light .bdg.b3 / .bdg.dn', selector: 'html[data-theme="light"] .bdg.b3' },
    { name: 'dark .bdg.b1 / .bdg.ok', selector: 'html[data-theme="dark"] .bdg.b1' },
    { name: 'dark .bdg.b2 / .bdg.wr', selector: 'html[data-theme="dark"] .bdg.b2' },
    { name: 'dark .bdg.b3 / .bdg.dn', selector: 'html[data-theme="dark"] .bdg.b3' },
    { name: 'light #dash .trend-badge.trend-up', selector: 'html[data-theme="light"] .trend-badge.trend-up' },
    { name: 'light #dash .trend-badge.trend-down', selector: 'html[data-theme="light"] .trend-badge.trend-down' },
    { name: 'light #dash .trend-badge.trend-neutral', selector: 'html[data-theme="light"] .trend-badge.trend-neutral' },
    { name: 'dark #dash .trend-badge.trend-up', selector: 'html[data-theme="dark"] .trend-badge.trend-up' },
    { name: 'dark #dash .trend-badge.trend-down', selector: 'html[data-theme="dark"] .trend-badge.trend-down' },
    { name: 'dark #dash .trend-badge.trend-neutral', selector: 'html[data-theme="dark"] .trend-badge.trend-neutral' },
  ];

  for (const t of targets) {
    const { bg, fg } = extractLastRuleColors(css, t.selector);
    const ratio = contrastRatio(fg, bg);
    assert.ok(
      ratio >= 4.5,
      `${t.name} contrast ratio ${ratio.toFixed(2)}:1 (${fg} on ${bg}) is below WCAG AA 4.5:1`
    );
  }
});

test('clinical-light.css is bundled last so WCAG contrast rules take precedence', () => {
  const { CSS_FILES } = require(path.join(ROOT, 'src/services/frontend-bundler'));
  assert.equal(CSS_FILES[CSS_FILES.length - 1], 'css/clinical-light.css');
});
