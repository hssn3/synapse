'use strict';

/**
 * تست رگرسیون نمایش کامل هر ۴ ستون جدول «ماتریس مقایسه‌ای» شاخص‌ها (#indicator_slides) در موبایل (≤480px، نمای ۳۹۰px)
 * - در عرض ≤480px جدول .islide-table داخل .islide-table-wrap به‌جای قفل شدن روی min-width:580px
 *   و بیرون افتادن ستون‌های «هدف / عملکرد سال ۱۴۰۵» و «تغییرات و انحراف عملکرد (Δ٪)»،
 *   با table-layout:fixed و width:100% (و min-width:0) در عرض مفید کانتینر (≥335px) جا می‌گیرد.
 * - سرستون‌ها و سلول‌ها قابلیت شکستن/چندخطی (white-space:normal) دارند و بج .diff-badge خوانا می‌ماند.
 * - دسکتاپ (>480px)، داده‌ها، شمارش‌های پویا، جدول ویرایشگر (.islide-editor-table) و نمودارهای
 *   اصلاح‌شده (.islide-svg) کاملاً دست‌نخورده می‌مانند.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const LIGHT_CSS_PATH = path.join(ROOT, 'public/css/clinical-light.css');
const SLIDE_CSS_PATH = path.join(ROOT, 'public/css/indicator-slides.css');
const VIEW_JS_PATH = path.join(ROOT, 'public/js/views/quality/indicator-slides-view.js');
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

function toFaDigits(v) {
  return String(v == null ? '' : v).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
}

function createViewSandbox() {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  const sandbox = {
    window: { addEventListener: () => {} },
    document: {
      getElementById: (id) => dom[id] || null,
      fullscreenElement: null,
    },
    $: (id) => dom[id] || null,
    S: {
      page: 'indicators',
      user: {
        role_code: 'quality_control_manager',
        hospital_name: 'مرکز درمانی تست',
        permissions: ['view_indicator_slides', 'manage_indicators'],
      },
    },
    API: {
      indicatorSlidesExcelUrl: () => '/api/indicator-slides/export/excel',
    },
    canonicalRoleCode: (c) => c,
    fa: toFaDigits,
    esc: (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;'),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    console,
  };
  sandbox.window.S = sandbox.S;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(VIEW_JS_PATH, 'utf8'), ctx, { filename: 'indicator-slides-view.js' });
  return { ctx, dom };
}

describe('تست نمایش کامل ۴ ستون جدول ماتریس مقایسه‌ای شاخص‌ها (#indicator_slides) در موبایل (≤480px)', () => {
  const lightCss = fs.readFileSync(LIGHT_CSS_PATH, 'utf8');
  const slideCss = fs.readFileSync(SLIDE_CSS_PATH, 'utf8');
  const mobile480 = extractMaxWidth480Blocks(lightCss);
  const outside480 = stripMaxWidth480Blocks(lightCss);

  it('تست رندر پویا و ۴ ستونی جدول ماتریس مقایسه‌ای با ارقام فارسی و بج انحراف خوانا', () => {
    const { ctx } = createViewSandbox();
    const dynamicSlide = {
      slide_number: 1,
      section_id: 'hospital_macro',
      section_title: 'شاخص‌های کلان تست',
      title: 'گزارش تست ماتریس شاخص‌های کلان ۱۴۰۴-۱۴۰۵',
      unit: 'نفر / درصد',
      data: [
        ['تست پذیرش بستری (نفر)', 1520, 1710],
        ['تست درصد اشغال تخت (٪)', 72.5, 81],
        ['جمع سه ماهه اول تست', 2500, 2830],
        ['جمع کل سالانه تست', 9800, 10780],
      ],
    };

    const html = vm.runInContext(`renderSlideDataTable(${JSON.stringify(dynamicSlide)})`, ctx);

    assert.ok(html.includes('<table class="islide-table">'), 'جدول .islide-table باید تولید شود');
    assert.ok(html.includes('دوره زمانی / ماه'), 'سرستون ۱ یافت نشد');
    assert.ok(html.includes('عملکرد سال ۱۴۰۴ (مرجع پایه)'), 'سرستون ۲ یافت نشد');
    assert.ok(html.includes('هدف / عملکرد سال ۱۴۰۵'), 'سرستون ۳ یافت نشد');
    assert.ok(html.includes('تغییرات و انحراف عملکرد (Δ٪)'), 'سرستون ۴ یافت نشد');
    assert.equal((html.match(/<th\b/g) || []).length, 4, 'جدول ماتریس باید دقیقاً ۴ سرستون داشته باشد');
    assert.equal((html.match(/<tr\b/g) || []).length, 5, 'جدول تست باید ۱ ردیف سرستون + ۴ ردیف داده داشته باشد');
    assert.ok(html.includes('class="diff-badge diff-good"'), 'بج انحراف عملکرد باید در ستون چهارم رندر شود');
    assert.ok(html.includes('class="tr-summary"'), 'کلاس سطر فصلی باید حفظ شود');
    assert.ok(html.includes('class="tr-annual"'), 'کلاس سطر سالانه باید حفظ شود');
  });

  it('تست حذف min-width:580px، حذف اسکرول افقی wrap و قفل جدول روی پهنای ۱۰۰٪ با ۴ ستون مشخص در ≤480px', () => {
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-table-wrap\s*\{[^}]*width\s*:\s*100%\s*!important[^}]*max-width\s*:\s*100%\s*!important[^}]*min-width\s*:\s*0\s*!important[^}]*overflow-x\s*:\s*visible\s*!important/
    );
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-table-wrap\s*>\s*table\.islide-table[\s\S]*?\{[^}]*width\s*:\s*100%\s*!important[^}]*min-width\s*:\s*0\s*!important[^}]*max-width\s*:\s*100%\s*!important[^}]*table-layout\s*:\s*fixed\s*!important/
    );
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-table:not\(\.islide-editor-table\)\s+th,\s*#islideContainer\s+\.islide-table:not\(\.islide-editor-table\)\s+td\s*\{[^}]*white-space\s*:\s*normal\s*!important[^}]*overflow-wrap\s*:\s*break-word\s*!important/
    );
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-table:not\(\.islide-editor-table\)\s+\.diff-badge\s*\{[^}]*max-width\s*:\s*100%\s*!important[^}]*white-space\s*:\s*normal\s*!important/
    );
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-table:not\(\.islide-editor-table\)\s+th:first-child[\s\S]*?\{[^}]*position\s*:\s*static\s*!important[^}]*box-shadow\s*:\s*none\s*!important/
    );
  });

  it('تست بودجه پهنای هر ۴ ستون در ویوپورت ۳۹۰px (مجموع ۱۰۰٪، پهنای مفید ≥۳۳۰px و بدون بریدگی)', () => {
    const col1Match = mobile480.match(/td:nth-child\(1\)\s*\{[^}]*width\s*:\s*(\d+)%\s*!important/);
    const col2Match = mobile480.match(/td:nth-child\(2\)\s*\{[^}]*width\s*:\s*(\d+)%\s*!important/);
    const col3Match = mobile480.match(/td:nth-child\(3\)\s*\{[^}]*width\s*:\s*(\d+)%\s*!important/);
    const col4Match = mobile480.match(/td:nth-child\(4\)\s*\{[^}]*width\s*:\s*(\d+)%\s*!important/);

    assert.ok(col1Match && col2Match && col3Match && col4Match, 'درصد پهنای هر ۴ ستون باید صریح تعریف شده باشد');
    const w1 = Number(col1Match[1]);
    const w2 = Number(col2Match[1]);
    const w3 = Number(col3Match[1]);
    const w4 = Number(col4Match[1]);
    assert.equal(w1 + w2 + w3 + w4, 100, `مجموع درصد پهنای ۴ ستون باید دقیقاً ۱۰۰٪ باشد (مقدار: ${w1 + w2 + w3 + w4}٪)`);

    // بودجه پهنای مفید در ویوپورت ۳۹۰px:
    // main: 390 - 16 = 374 | player-card: 374 - 12 - 3 = 359 | cover-hero: 359 - 8 = 351
    // table-section (padding: 10px 6px, border: 1px): 351 - 12 - 2 = 337 | table-wrap (border: 1px): 335
    const usableTableWidth = 390 - 16 - 15 - 8 - 14 - 2;
    assert.ok(usableTableWidth >= 330, `پهنای مفید جدول ماتریس در ۳۹۰px باید دست‌کم ۳۳۰px باشد (مقدار: ${usableTableWidth})`);
    assert.ok((usableTableWidth * w1) / 100 >= 105, 'ستون عنوان دوره باید دست‌کم ۱۰۵px پهنا داشته باشد');
    assert.ok((usableTableWidth * w2) / 100 >= 60, 'ستون عملکرد ۱۴۰۴ باید دست‌کم ۶۰px پهنا داشته باشد');
    assert.ok((usableTableWidth * w3) / 100 >= 60, 'ستون هدف/عملکرد ۱۴۰۵ باید دست‌کم ۶۰px پهنا داشته باشد');
    assert.ok((usableTableWidth * w4) / 100 >= 90, 'ستون تغییرات و انحراف (Δ٪) باید دست‌کم ۹۰px پهنا داشته باشد');
  });

  it('تست دست‌نخورده ماندن دسکتاپ (>480px)، نمودارهای اصلاح‌شده و سایر اصلاح‌های موبایل', () => {
    assert.equal(
      outside480.includes('#islideContainer .islide-table-wrap'),
      false,
      'قواعد موبایلی #islideContainer .islide-table-wrap نباید بیرون از @media (max-width: 480px) باشند'
    );
    assert.equal(
      outside480.includes('#islideContainer table.islide-table:not(.islide-editor-table)'),
      false,
      'قواعد موبایلی جدول ماتریس نباید بیرون از @media (max-width: 480px) باشند'
    );
    assert.match(slideCss, /\.islide-table-section\s*\{[^}]*padding\s*:\s*18px\s+22px/, 'قواعد پایه دسکتاپ .islide-table-section در indicator-slides.css نباید تغییر کرده باشد');
    assert.ok(mobile480.includes('#islideContainer .islide-svg-wrap > svg.islide-svg'), 'قواعد نمودارهای شاخص‌ها در موبایل نباید آسیب دیده باشد');
    assert.ok(mobile480.includes('#dashSafetyCount'), 'قواعد برچسب شمارش جدول ایمنی موبایل نباید آسیب دیده باشد');
  });

  it('تست حضور و ترتیب درست قواعد در باندل تولیدی (app.bundle.css و app.bundle.js)', () => {
    assert.ok(fs.existsSync(BUNDLE_CSS_PATH), 'فایل public/dist/app.bundle.css وجود ندارد');
    assert.ok(fs.existsSync(BUNDLE_JS_PATH), 'فایل public/dist/app.bundle.js وجود ندارد');

    const bundleCss = fs.readFileSync(BUNDLE_CSS_PATH, 'utf8');
    const bundleJs = fs.readFileSync(BUNDLE_JS_PATH, 'utf8');
    const bundle480 = extractMaxWidth480Blocks(bundleCss);

    const mobileTable580Idx = bundleCss.indexOf('min-width: 580px !important');
    const newMatrixTableIdx = bundleCss.lastIndexOf('#islideContainer .islide-table-wrap > table.islide-table');

    assert.ok(mobileTable580Idx >= 0, 'قاعده عمومی min-width: 580px !important در mobile-system.css داخل باندل یافت نشد');
    assert.ok(
      newMatrixTableIdx > mobileTable580Idx,
      'قواعد ≤480px جدول ماتریس شاخص‌ها باید پس از mobile-system.css در باندل قرار بگیرند تا min-width:580px را بازنویسی کنند'
    );
    assert.ok(
      bundle480.includes('#islideContainer .islide-table-wrap') && bundle480.includes('table-layout: fixed !important'),
      'قواعد جا شدن ۴ ستون جدول ماتریس در @media (max-width: 480px) باندل CSS یافت نشد'
    );
    assert.ok(bundleJs.includes('function renderSlideDataTable'), 'تابع renderSlideDataTable در باندل JS یافت نشد');
  });
});
