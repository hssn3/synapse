'use strict';

/**
 * تست رگرسیون نمایش کامل نمودارهای شاخص‌ها (#indicator_slides) در موبایل (≤480px، نمای ۳۹۰px)
 * - در عرض ≤480px نمودارهای «شاخص‌های شمارشی» و «شاخص‌های درصدی» (و نمودارهای تک‌محوره)
 *   به‌جای قفل شدن روی min-width:860px و بریدگی افقی، با viewBox موجود به پهنای 100% کانتینر
 *   و ارتفاع خودکار (height:auto، min-width:0، min-height:0) مقیاس می‌شوند.
 * - پوشش .islide-svg-wrap در ≤480px بدون اسکرول افقی (overflow-x:visible) است.
 * - کارت‌ها و ویوپورت (.islide-player-card، .islide-cover-hero، .islide-chart-viewport،
 *   .islide-split-chart-card) از پهنای عرض ۳۹۰px بهتر استفاده می‌کنند تا نمودار خوانا باشد.
 * - دسکتاپ (>480px)، داده‌ها، محاسبات پویا و سایر بخش‌ها کاملاً دست‌نخورده می‌مانند.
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

describe('تست نمایش کامل نمودارهای شاخص‌ها (#indicator_slides) در موبایل (≤480px)', () => {
  const lightCss = fs.readFileSync(LIGHT_CSS_PATH, 'utf8');
  const slideCss = fs.readFileSync(SLIDE_CSS_PATH, 'utf8');
  const mobile480 = extractMaxWidth480Blocks(lightCss);
  const outside480 = stripMaxWidth480Blocks(lightCss);

  it('تست رندر پویا و بدون سخت‌کد نمودارهای شمارشی و درصدی با viewBox معتبر برای مقیاس ۱۰۰٪', () => {
    const { ctx } = createViewSandbox();
    const dynamicSlide = {
      slide_number: 1,
      section_id: 'hospital_macro',
      section_title: 'شاخص‌های کلان تست',
      title: 'گزارش تست شاخص‌های کلان ۱۴۰۴-۱۴۰۵',
      unit: 'تعداد / شاخص',
      year_from: 1404,
      year_to: 1405,
      data: [
        ['تست پذیرش بستری (نفر)', 1520, 1710],
        ['تست مراجعه اورژانس (نفر)', 980, 1120],
        ['تست اعمال جراحی (مورد)', 430, 495],
        ['تست درصد اشغال تخت (٪)', 72.5, 81],
        ['تست درصد انطباق ایمنی (٪)', 84, 92],
      ],
    };

    const html = vm.runInContext(`
      ISLIDE_STATE.chartFilter = 'all';
      renderSvgChart(${JSON.stringify(dynamicSlide)}, ISLIDE_THEMES.hospital_macro);
    `, ctx);

    assert.ok(html.includes('شاخص‌های شمارشی'), 'عنوان نمودار «شاخص‌های شمارشی» یافت نشد');
    assert.ok(html.includes('شاخص‌های درصدی'), 'عنوان نمودار «شاخص‌های درصدی» یافت نشد');
    assert.ok(html.includes('همه دوره‌ها (۵)'), 'شمارش پویا برای ۵ ردیف تست باید «همه دوره‌ها (۵)» باشد');

    const svgMatches = [...html.matchAll(/<svg\b[^>]*class="islide-svg"[^>]*>/g)];
    assert.equal(svgMatches.length, 2, 'برای اسلاید ترکیبی باید ۲ نمودار SVG (شمارشی و درصدی) تولید شود');
    for (const m of svgMatches) {
      assert.match(m[0], /viewBox="0 0 900 \d+(?:\.\d+)?"/, 'هر SVG باید viewBox پویا داشته باشد');
      assert.match(m[0], /preserveAspectRatio="xMidYMid meet"/, 'هر SVG باید preserveAspectRatio="xMidYMid meet" داشته باشد');
    }

    const cntBlock = html.match(/<div class="islide-svg-wrap"[^>]*data-chart-axis="count"[\s\S]*?<\/svg>\s*<\/div>/);
    const pctBlock = html.match(/<div class="islide-svg-wrap"[^>]*data-chart-axis="percent"[\s\S]*?<\/svg>\s*<\/div>/);
    assert.ok(cntBlock && pctBlock, 'هر دو پوشش .islide-svg-wrap برای محور شمارشی و درصدی باید وجود داشته باشند');
    assert.equal((cntBlock[0].match(/class="chart-group"/g) || []).length, 3, 'نمودار شمارشی باید دقیقاً ۳ گروه ستون پویا داشته باشد');
    assert.equal((pctBlock[0].match(/class="chart-group"/g) || []).length, 2, 'نمودار درصدی باید دقیقاً ۲ گروه ستون پویا داشته باشد');
  });

  it('تست قواعد ≤480px برای مقیاس ۱۰۰٪ SVG، حذف min-width:860px و حذف اسکرول افقی wrap', () => {
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-svg-wrap\s*\{[^}]*width\s*:\s*100%\s*!important[^}]*max-width\s*:\s*100%\s*!important[^}]*min-width\s*:\s*0\s*!important[^}]*overflow-x\s*:\s*visible\s*!important/
    );
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-svg-wrap\s*>\s*svg\.islide-svg[\s\S]*?\{[^}]*display\s*:\s*block\s*!important[^}]*width\s*:\s*100%\s*!important[^}]*min-width\s*:\s*0\s*!important[^}]*max-width\s*:\s*100%\s*!important[^}]*height\s*:\s*auto\s*!important[^}]*min-height\s*:\s*0\s*!important[^}]*max-height\s*:\s*none\s*!important/
    );
  });

  it('تست بهینه‌سازی پهنای کارت و ویوپورت در موبایل ۳۹۰px (عبور پهنای مفید نمودار از ۳۱۰px)', () => {
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-player-card[\s\S]*?\{[^}]*padding\s*:\s*10px\s+6px\s*!important[^}]*box-sizing\s*:\s*border-box\s*!important/
    );
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-cover-hero\s*\{[^}]*padding\s*:\s*16px\s+4px\s*!important[^}]*box-sizing\s*:\s*border-box\s*!important/
    );
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-chart-viewport\s*\{[^}]*width\s*:\s*100%\s*!important[^}]*padding\s*:\s*10px\s+6px\s*!important[^}]*box-sizing\s*:\s*border-box\s*!important/
    );
    assert.match(
      mobile480,
      /#islideContainer\s+\.islide-split-chart-card\s*\{[^}]*width\s*:\s*100%\s*!important[^}]*padding\s*:\s*10px\s+6px\s*!important[^}]*box-sizing\s*:\s*border-box\s*!important/
    );

    // محاسبه بودجه پهنای مفید در ویوپورت ۳۹۰px (با پدینگ ۸px از .main + ۶px از .islide-player-card + ۴px از .islide-cover-hero + ۶px از .islide-chart-viewport + ۶px از .islide-split-chart-card و مرزها)
    const viewport = 390;
    const mainInner = viewport - 16; // padding: 6px 8px در mobile-system.css
    const playerInner = mainInner - 12 - 3; // padding: 10px 6px + border 1.5px*2
    const coverInner = playerInner - 8; // padding: 16px 4px
    const chartViewportInner = coverInner - 12 - 2; // padding: 10px 6px + border 1px*2
    const splitCardInner = chartViewportInner - 12 - 2; // padding: 10px 6px + border 1px*2
    assert.ok(coverInner >= 345, `پهنای .islide-chart-viewport باید دست‌کم ۳۴۵px باشد (مقدار: ${coverInner})`);
    assert.ok(chartViewportInner >= 330, `پهنای .islide-split-chart-card باید دست‌کم ۳۳۰px باشد (مقدار: ${chartViewportInner})`);
    assert.ok(splitCardInner >= 315, `پهنای مفید .islide-svg-wrap در ۳۹۰px باید دست‌کم ۳۱۵px باشد (مقدار: ${splitCardInner})`);
  });

  it('تست دست‌نخورده ماندن دسکتاپ (>480px) و سایر اصلاح‌های قبلی موبایل', () => {
    assert.equal(
      outside480.includes('#islideContainer .islide-svg'),
      false,
      'قواعد موبایلی #islideContainer .islide-svg نباید بیرون از @media (max-width: 480px) باشند'
    );
    assert.equal(
      outside480.includes('#islideContainer .islide-split-chart-card'),
      false,
      'قواعد موبایلی #islideContainer .islide-split-chart-card نباید بیرون از @media (max-width: 480px) باشند'
    );
    assert.match(slideCss, /\.islide-svg\s*\{[^}]*min-height\s*:\s*330px/, 'قواعد پایه دسکتاپ .islide-svg در indicator-slides.css نباید تغییر کرده باشد');
    assert.ok(mobile480.includes('#dashSafetyCount'), 'قواعد برچسب شمارش جدول ایمنی موبایل نباید آسیب دیده باشد');
    assert.ok(mobile480.includes('.top.g .gsearch input#gsq'), 'قواعد جست‌وجوی سراسری موبایل نباید آسیب دیده باشد');
    assert.ok(mobile480.includes('.dir-tblwrap'), 'قواعد جدول ابلاغیه موبایل نباید آسیب دیده باشد');
  });

  it('تست حضور و ترتیب درست قواعد در باندل تولیدی (app.bundle.css و app.bundle.js)', () => {
    assert.ok(fs.existsSync(BUNDLE_CSS_PATH), 'فایل public/dist/app.bundle.css وجود ندارد');
    assert.ok(fs.existsSync(BUNDLE_JS_PATH), 'فایل public/dist/app.bundle.js وجود ندارد');

    const bundleCss = fs.readFileSync(BUNDLE_CSS_PATH, 'utf8');
    const bundleJs = fs.readFileSync(BUNDLE_JS_PATH, 'utf8');
    const bundle480 = extractMaxWidth480Blocks(bundleCss);

    const oldMinWidth860Idx = bundleCss.indexOf('min-width: 860px');
    const mobileSysIdx = bundleCss.indexOf('.top .gsearch, .scut');
    const mobileStackIdx = bundleCss.indexOf('.top .gsearch, .top .scut, .top .uchip');
    const newMobileChartIdx = bundleCss.lastIndexOf('#islideContainer .islide-svg-wrap > svg.islide-svg');

    assert.ok(oldMinWidth860Idx >= 0, 'قاعده قبلی min-width: 860px در indicator-slides.css داخل باندل یافت نشد');
    assert.ok(mobileSysIdx >= 0, 'قواعد mobile-system.css در باندل یافت نشد');
    assert.ok(mobileStackIdx >= 0, 'قواعد mobile-stack.css در باندل یافت نشد');
    assert.ok(
      newMobileChartIdx > oldMinWidth860Idx && newMobileChartIdx > mobileSysIdx && newMobileChartIdx > mobileStackIdx,
      'قواعد ≤480px نمودار شاخص‌ها باید پس از indicator-slides.css، mobile-system.css و mobile-stack.css در باندل قرار بگیرند'
    );
    assert.ok(
      bundle480.includes('#islideContainer .islide-svg-wrap') && bundle480.includes('min-width: 0 !important'),
      'قواعد مقیاس ۱۰۰٪ نمودار در @media (max-width: 480px) باندل CSS یافت نشد'
    );
    assert.ok(bundleJs.includes('function renderSingleSvgPlot'), 'تابع renderSingleSvgPlot در باندل JS یافت نشد');
    assert.ok(bundleJs.includes('class="islide-svg-wrap"'), 'کلاس islide-svg-wrap در باندل JS یافت نشد');
  });
});
