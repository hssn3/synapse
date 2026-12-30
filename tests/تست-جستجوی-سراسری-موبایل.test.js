'use strict';

/**
 * تست رگرسیون دسترس‌پذیری جست‌وجوی سراسری در موبایل (≤480px، نمای ۳۹۰×۸۴۴)
 * - در عرض ≤480px ورودی جست‌وجوی سراسری (.top.g .gsearch / #gsq) قابل مشاهده، راست‌چین،
 *   تمام‌عرض بدون اسکرول افقی و قابل لمس (حداقل ۴۴px) است و نتایج (#gsres) بریده نمی‌شوند.
 * - قواعد جدید صرفاً داخل @media (max-width: 480px) قرار دارند و دسکتاپ (>480px) دست‌نخورده می‌ماند.
 * - در باندل تولیدی (app.bundle.css) قواعد نمایش جست‌وجوی موبایل پس از قواعد پنهان‌سازی
 *   mobile-system.css و mobile-stack.css قرار می‌گیرند تا در cascade پیروز شوند.
 * - جدول ابلاغیه موبایل، دکمه حالت تیره و عملکرد واقعی جست‌وجوی سراسری (gsRun/gsDraw/gsOpen) سالم می‌مانند.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const LIGHT_CSS_PATH = path.join(ROOT, 'public/css/clinical-light.css');
const ROUTER_JS_PATH = path.join(ROOT, 'public/js/core/08-router-routes.js');
const BUNDLE_CSS_PATH = path.join(ROOT, 'public/dist/app.bundle.css');
const BUNDLE_JS_PATH = path.join(ROOT, 'public/dist/app.bundle.js');

function extractMaxWidth480Blocks(cssText) {
  const blocks = [];
  const re = /@media\s*\(\s*max-width\s*:\s*480px\s*\)\s*\{/g;
  let match;
  while ((match = re.exec(cssText)) !== null) {
    let depth = 1;
    let i = match.index + match[0].length;
    while (i < cssText.length && depth > 0) {
      if (cssText[i] === '{') depth += 1;
      else if (cssText[i] === '}') depth -= 1;
      i += 1;
    }
    blocks.push(cssText.slice(match.index, i));
  }
  return blocks.join('\n');
}

function stripMaxWidth480Blocks(cssText) {
  let out = '';
  let lastIndex = 0;
  const re = /@media\s*\(\s*max-width\s*:\s*480px\s*\)\s*\{/g;
  let match;
  while ((match = re.exec(cssText)) !== null) {
    out += cssText.slice(lastIndex, match.index);
    let depth = 1;
    let i = match.index + match[0].length;
    while (i < cssText.length && depth > 0) {
      if (cssText[i] === '{') depth += 1;
      else if (cssText[i] === '}') depth -= 1;
      i += 1;
    }
    lastIndex = i;
  }
  out += cssText.slice(lastIndex);
  return out;
}

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toFaDigits(n) {
  return String(n == null ? '' : n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

describe('تست رگرسیون دسترس‌پذیری جست‌وجوی سراسری در موبایل (≤480px)', () => {
  const lightCss = fs.readFileSync(LIGHT_CSS_PATH, 'utf8');
  const mobile480 = extractMaxWidth480Blocks(lightCss);
  const outside480 = stripMaxWidth480Blocks(lightCss);

  it('تست نمایش کامل، راست‌چین، بدون اسکرول افقی و قابل لمس بودن جست‌وجوی سراسری در ≤480px', () => {
    assert.match(
      mobile480,
      /\.top\.g\s+\.gsearch\s*\{[^}]*display\s*:\s*block\s*!important[^}]*visibility\s*:\s*visible\s*!important[^}]*opacity\s*:\s*1\s*!important/
    );
    assert.match(
      mobile480,
      /\.top\.g\s+\.gsearch\s*\{[^}]*flex\s*:\s*1\s+0\s+100%\s*!important[^}]*width\s*:\s*100%\s*!important[^}]*min-width\s*:\s*0\s*!important[^}]*max-width\s*:\s*100%\s*!important/
    );
    assert.match(
      mobile480,
      /\.top\.g\s+\.gsearch\s+input#gsq\s*\{[^}]*height\s*:\s*44px\s*!important[^}]*min-height\s*:\s*44px\s*!important[^}]*direction\s*:\s*rtl\s*!important[^}]*text-align\s*:\s*right\s*!important/
    );
    assert.match(
      mobile480,
      /\.top,\s*\.top\.g\s*\{[^}]*overflow\s*:\s*visible\s*!important/
    );
    assert.match(
      mobile480,
      /\.top\.g\s+\.gsearch\s+\.gsres\s*\{[^}]*max-width\s*:\s*100%\s*!important[^}]*overflow-x\s*:\s*hidden\s*!important[^}]*z-index\s*:\s*950\s*!important/
    );
    assert.match(
      mobile480,
      /\.top\.g\s+\.gsearch\s+\.gsres\.hide\s*\{[^}]*display\s*:\s*none\s*!important/
    );
    assert.match(
      mobile480,
      /\.top\.g\s+\.gsearch\s+\.gsres\s+\.gs-item\s*\{[^}]*min-height\s*:\s*44px\s*!important/
    );
    assert.ok(
      mobile480.includes('html[data-theme="light"] .top.g .gsearch input#gsq') &&
      mobile480.includes('html[data-theme="light"] .top.g .gsearch .gsres'),
      'استایل کنتراست تم روشن برای جست‌وجوی موبایل و فهرست نتایج یافت نشد'
    );
  });

  it('تست انحصار قواعد جدید به ≤480px و دست‌نخورده ماندن دسکتاپ، جدول ابلاغیه و دکمه حالت تیره', () => {
    assert.equal(
      outside480.includes('input#gsq'),
      false,
      'قواعد موبایلی input#gsq نباید بیرون از @media (max-width: 480px) قرار بگیرند'
    );
    assert.equal(
      outside480.includes('.gsearch .gsres'),
      false,
      'قواعد موبایلی .gsearch .gsres نباید بیرون از @media (max-width: 480px) قرار بگیرند'
    );
    assert.equal(
      outside480.includes('#side.show-tree .ssearch'),
      false,
      'قواعد موبایلی #side.show-tree .ssearch نباید بیرون از @media (max-width: 480px) قرار بگیرند'
    );
    assert.ok(mobile480.includes('.dir-tblwrap'), 'قواعد جدول ابلاغیه موبایل نباید آسیب دیده باشد');
    assert.ok(lightCss.includes('body.app-shell .syn-theme-fab'), 'قواعد دکمه حالت تیره نباید آسیب دیده باشد');
  });

  it('تست پیروزی در ترتیب cascade باندل تولیدی (پس از mobile-system و mobile-stack)', () => {
    assert.ok(fs.existsSync(BUNDLE_CSS_PATH), 'فایل public/dist/app.bundle.css وجود ندارد');
    assert.ok(fs.existsSync(BUNDLE_JS_PATH), 'فایل public/dist/app.bundle.js وجود ندارد');

    const bundleCss = fs.readFileSync(BUNDLE_CSS_PATH, 'utf8');
    const bundleJs = fs.readFileSync(BUNDLE_JS_PATH, 'utf8');
    const bundle480 = extractMaxWidth480Blocks(bundleCss);

    const hideIdx1 = bundleCss.indexOf('.top .gsearch, .scut');
    const hideIdx2 = bundleCss.indexOf('.top .gsearch, .top .scut, .top .uchip');
    const showIdx = bundleCss.lastIndexOf('.top.g .gsearch input#gsq');

    assert.ok(hideIdx1 >= 0, 'قاعده پنهان‌سازی mobile-system.css در باندل یافت نشد');
    assert.ok(hideIdx2 >= 0, 'قاعده پنهان‌سازی mobile-stack.css در باندل یافت نشد');
    assert.ok(showIdx > hideIdx1 && showIdx > hideIdx2, 'قواعد نمایش جست‌وجوی موبایل باید پس از قواعد پنهان‌سازی در app.bundle.css قرار بگیرند');
    assert.ok(bundle480.includes('.top.g .gsearch input#gsq'), 'قواعد input#gsq درون @media (max-width: 480px) در باندل CSS یافت نشد');
    assert.ok(bundle480.includes('.dir-tblwrap'), 'جدول ابلاغیه موبایل در باندل CSS حفظ نشده است');
    assert.ok(bundleCss.includes('body.app-shell .syn-theme-fab'), 'دکمه حالت تیره در باندل CSS حفظ نشده است');

    assert.ok(bundleJs.includes('id="gsq"'), 'ورودی جست‌وجوی سراسری #gsq در باندل JS یافت نشد');
    assert.ok(bundleJs.includes('oninput="gsInput(this.value)"'), 'رویداد gsInput در باندل JS یافت نشد');
  });

  it('تست عملکرد جست‌وجوی سراسری (gsRun / gsDraw / gsOpen / gsClose) با ورودی فارسی', async () => {
    const routerCode = fs.readFileSync(ROUTER_JS_PATH, 'utf8');
    const startIdx = routerCode.indexOf('let __gsTimer = null');
    const endIdx = routerCode.indexOf('// ---- شمارنده‌های «جدید»');
    assert.ok(startIdx >= 0 && endIdx > startIdx, 'بلوک جست‌وجوی سراسری در 08-router-routes.js یافت نشد');

    const classes = new Set(['gsres', 'hide']);
    const gsresEl = {
      innerHTML: '',
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      querySelectorAll: () => [],
      querySelector: () => null,
    };
    let blurred = false;
    const gsqEl = { blur: () => { blurred = true; }, focus: () => {}, select: () => {} };
    const dom = { gsres: gsresEl, gsq: gsqEl };
    const navigated = [];

    const sandbox = {
      $: (id) => dom[id] || null,
      document: {
        addEventListener: () => {},
        querySelector: () => null,
      },
      esc: escHtml,
      fa: toFaDigits,
      NAV_GROUPS: [
        { items: [{ k: 'directives', t: 'ابلاغیه و دستور' }, { k: 'acc', t: 'اعتباربخشی' }] },
      ],
      HUB_CARDS: { accreditation: [], quality: [], org: [] },
      S: {},
      go: (p) => navigated.push(p),
      openMeasure: () => {},
      API: {
        globalSearch: async (q) => ({
          total: 1,
          groups: [
            {
              key: 'measure',
              fa: 'سنجه‌های اعتباربخشی',
              icon: '📋',
              page: 'acc',
              items: [{ id: 'm-101', code: 'A-1-1', title: `سنجه ${q} و ایمنی بیمار`, sub: 'محور ایمنی' }],
            },
          ],
        }),
      },
      setTimeout,
      clearTimeout,
    };

    const ctx = vm.createContext(sandbox);
    vm.runInContext(routerCode.slice(startIdx, endIdx), ctx, { filename: 'global-search.js' });

    await ctx.gsRun('بهداشت');
    assert.equal(classes.has('hide'), false, 'با اجرای جست‌وجو فهرست نتایج #gsres باید نمایش داده شود');
    assert.ok(gsresEl.innerHTML.includes('A-1-1'), 'کد سنجه باید در نتایج جست‌وجو نمایش داده شود');
    assert.ok(gsresEl.innerHTML.includes('<mark>بهداشت</mark>'), 'عبارت جست‌وجو باید در نتایج برجسته شود');

    ctx.gsOpen(0);
    assert.equal(classes.has('hide'), true, 'پس از انتخاب نتیجه، فهرست نتایج باید بسته شود');
    assert.equal(blurred, true, 'پس از انتخاب نتیجه، فوکوس ورودی باید برداشته شود');
    assert.deepEqual(navigated, ['acc']);
  });
});
