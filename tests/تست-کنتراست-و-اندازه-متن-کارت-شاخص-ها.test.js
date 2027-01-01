'use strict';

/**
 * تست رگرسیون کنتراست (WCAG AA >= 4.5:1) و حداقل اندازه فونت (>= 11px)
 * برای متن‌های ریز کارت‌های شاخص (#indicators / .islide-kpi-card) در دسکتاپ و موبایل ۳۹۰px
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const LIGHT_CSS_PATH = path.join(ROOT, 'public/css/clinical-light.css');
const BUNDLE_CSS_PATH = path.join(ROOT, 'public/dist/app.bundle.css');

function parseHex(hex) {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  assert.equal(full.length, 6, `کد رنگ نامعتبر: ${hex}`);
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

function findLastRuleBody(css, selectorSnippet) {
  const ruleRe = /([^{}]+)\{([^{}]+)\}/g;
  let match;
  let lastBody = null;
  while ((match = ruleRe.exec(css)) !== null) {
    const selectors = match[1].split(',').map((s) => s.replace(/\/\*[\s\S]*?\*\//g, '').trim());
    if (selectors.includes(selectorSnippet)) {
      lastBody = match[2];
    }
  }
  assert.ok(lastBody, `قاعده CSS با سلکتور دقیق ${selectorSnippet} یافت نشد`);
  return lastBody;
}

function extractColor(body) {
  const m = body.match(/(?:^|[;\s])color\s*:\s*(#[0-9a-fA-F]{3,6})/);
  assert.ok(m, `رنگ hex برای متن در قاعده یافت نشد: ${body}`);
  return m[1];
}

function extractBackground(body) {
  const m = body.match(/background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})/);
  assert.ok(m, `رنگ hex برای پس‌زمینه در قاعده یافت نشد: ${body}`);
  return m[1];
}

function extractFontSizePx(body) {
  const m = body.match(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)px/);
  assert.ok(m, `اندازه فونت پیکسلی در قاعده یافت نشد: ${body}`);
  return parseFloat(m[1]);
}

describe('تست رگرسیون کنتراست و اندازه متن ریز کارت‌های شاخص (#indicators)', () => {
  const css = fs.readFileSync(LIGHT_CSS_PATH, 'utf8');
  const marker = 'html[data-theme="light"] .islide-kpi-card {';
  const blockIdx = css.indexOf(marker);
  assert.ok(blockIdx !== -1, 'بلوک اصلاح کنتراست .islide-kpi-card در clinical-light.css یافت نشد');
  const kpiBlock = css.slice(blockIdx);

  it('تست ۱: کنتراست متن‌های ریز و برچسب‌های .islide-kpi-card در تم روشن حداقل ۴٫۵ به ۱ است (روی پس‌زمینه کارت و پس‌زمینه صفحه #edf1f6)', () => {
    const cardBg = extractBackground(findLastRuleBody(kpiBlock, 'html[data-theme="light"] .islide-kpi-card'));
    const pageBg = '#edf1f6';

    const textSelectors = [
      'html[data-theme="light"] .islide-kpi-card .kpi-sub',
      'html[data-theme="light"] .islide-kpi-card .kpi-title',
      'html[data-theme="light"] .islide-kpi-card .kpi-unit',
      'html[data-theme="light"] .islide-kpi-card .kpi-badge-note',
      'html[data-theme="light"] .islide-kpi-card .kpi-val',
    ];
    for (const sel of textSelectors) {
      const fg = extractColor(findLastRuleBody(kpiBlock, sel));
      const ratioCard = contrastRatio(fg, cardBg);
      const ratioPage = contrastRatio(fg, pageBg);
      assert.ok(
        ratioCard >= 4.5,
        `کنتراست ${sel} روی پس‌زمینه کارت (${fg} روی ${cardBg}) برابر ${ratioCard.toFixed(2)}:1 و کمتر از ۴٫۵:۱ است`
      );
      assert.ok(
        ratioPage >= 4.5,
        `کنتراست ${sel} روی پس‌زمینه روشن صفحه (${fg} روی ${pageBg}) برابر ${ratioPage.toFixed(2)}:1 و کمتر از ۴٫۵:۱ است`
      );
    }

    const pillSelectors = [
      'html[data-theme="light"] .islide-kpi-card .kpi-trend-pill',
      'html[data-theme="light"] .islide-kpi-card .kpi-pill-amber',
      'html[data-theme="light"] .islide-kpi-card .kpi-pill-critical',
      'html[data-theme="light"] .islide-kpi-card .kpi-pill-excellent',
      'html[data-theme="light"] .islide-kpi-card .kpi-sample-tag',
      'html[data-theme="light"] .islide-kpi-card .kpi-live-tag',
    ];
    for (const sel of pillSelectors) {
      const body = findLastRuleBody(kpiBlock, sel);
      const fg = extractColor(body);
      const bg = extractBackground(body);
      const ratio = contrastRatio(fg, bg);
      assert.ok(
        ratio >= 4.5,
        `کنتراست برچسب ${sel} (${fg} روی ${bg}) برابر ${ratio.toFixed(2)}:1 و کمتر از ۴٫۵:۱ است`
      );
    }

    // تم تاریک نیز باید کنتراست کافی داشته باشد
    const darkSubFg = extractColor(findLastRuleBody(kpiBlock, 'html[data-theme="dark"] .islide-kpi-card .kpi-sub'));
    const darkRatio = contrastRatio(darkSubFg, '#0f172a');
    assert.ok(darkRatio >= 4.5, `کنتراست .kpi-sub در تم تاریک (${darkRatio.toFixed(2)}:1) کمتر از ۴٫۵:۱ است`);
  });

  it('تست ۲: اندازه فونت متن‌های ریز کارت شاخص در دسکتاپ و موبایل ۳۹۰px حداقل ۱۱ پیکسل است و 9.5px/line-clamp خنثی می‌شود', () => {
    const desktopSizedSelectors = [
      'html[data-theme="light"] .islide-kpi-card .kpi-sub',
      'html[data-theme="light"] .islide-kpi-card .kpi-trend-pill',
      'html[data-theme="light"] .islide-kpi-card .kpi-badge-note',
      'html[data-theme="light"] .islide-kpi-card .kpi-unit',
      'html[data-theme="light"] .islide-kpi-card .kpi-sample-tag',
      'html[data-theme="light"] .islide-kpi-card .kpi-live-tag',
    ];
    for (const sel of desktopSizedSelectors) {
      const fsPx = extractFontSizePx(findLastRuleBody(kpiBlock, sel));
      assert.ok(fsPx >= 11, `اندازه فونت ${sel} در دسکتاپ (${fsPx}px) نباید کمتر از 11px باشد`);
    }

    const mediaOpen = '@media (max-width: 768px) {';
    const mediaIdx = kpiBlock.indexOf(mediaOpen);
    assert.ok(mediaIdx !== -1, 'بلوک @media (max-width: 768px) برای خنثی‌سازی 9.5px در موبایل یافت نشد');
    const mobileBlock = kpiBlock.slice(mediaIdx + mediaOpen.length);

    const mobileSubBody = findLastRuleBody(mobileBlock, '.islide-kpi-card .kpi-sub');
    const mobileSubPx = extractFontSizePx(mobileSubBody);
    assert.ok(mobileSubPx >= 11, `اندازه فونت .kpi-sub در موبایل (${mobileSubPx}px) نباید کمتر از 11px باشد`);
    assert.match(mobileSubBody, /-webkit-line-clamp\s*:\s*unset\s*!important/, 'line-clamp باید در موبایل برداشته شود');
    assert.match(mobileSubBody, /overflow\s*:\s*visible\s*!important/, 'overflow باید در موبایل visible باشد');
    assert.match(mobileSubBody, /white-space\s*:\s*normal\s*!important/, 'white-space باید در موبایل normal باشد');

    const mobilePillBody = findLastRuleBody(mobileBlock, '.islide-kpi-card .kpi-trend-pill');
    const mobilePillPx = extractFontSizePx(mobilePillBody);
    assert.ok(mobilePillPx >= 11, `اندازه فونت .kpi-trend-pill در موبایل (${mobilePillPx}px) نباید کمتر از 11px باشد`);
    assert.match(mobilePillBody, /white-space\s*:\s*normal\s*!important/, 'برچسب روند در موبایل ۳۹۰ باید اجازه شکست خط داشته باشد تا سرریز افقی ندهد');
  });

  it('تست ۳: باندل تولیدی app.bundle.css قواعد اصلاح کنتراست و فونت شاخص‌ها را پس از indicator-slides.css و mobile-system.css در بر دارد', () => {
    const bundle = fs.readFileSync(BUNDLE_CSS_PATH, 'utf8');
    const oldSubMatch = bundle.match(/\.islide-kpi-card\s+\.kpi-sub\s*\{/);
    const oldMobile95Match = bundle.match(/font-size\s*:\s*9\.5px\s*!important/);
    const fixMatch = bundle.match(/html\[data-theme="light"\]\s+\.islide-kpi-card\s*\{/);

    assert.ok(oldSubMatch, 'قاعده پایه .islide-kpi-card .kpi-sub در باندل یافت نشد');
    assert.ok(oldMobile95Match, 'قاعده قدیمی 9.5px در mobile-system.css داخل باندل یافت نشد');
    assert.ok(fixMatch, 'قاعده جدید html[data-theme="light"] .islide-kpi-card در باندل یافت نشد');
    assert.ok(fixMatch.index > oldSubMatch.index && fixMatch.index > oldMobile95Match.index,
      'قواعد اصلاح کنتراست و فونت کارت‌های شاخص باید پس از indicator-slides.css و mobile-system.css در باندل قرار بگیرند');
  });
});
