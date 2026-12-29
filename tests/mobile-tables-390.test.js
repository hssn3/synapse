'use strict';
/**
 * آزمون رگرسیون موبایل ۳۹۰×۸۴۴ (≤520px) برای سه جدول کلیدی:
 * ۱) فهرست «گزارش خطا و وقایع»
 * ۲) «چک‌لیست‌های ارزیابی»
 * ۳) «بازدید میدانی ایمنی بیمار»
 *
 * تضمین می‌کند:
 * - قواعد کارتی فقط درون @media (max-width: 520px) اعمال می‌شوند و دسکتاپ (>520px) دست‌نخورده است.
 * - هر سه جدول در عرض ۳۹۰px از min-width:580px آزاد شده (min-width:0، max-width:100%) و بدون اسکرول افقی کارتی می‌شوند.
 * - متن شرح خطا و عناوین طولانی بدون بریدگی (white-space:normal، overflow:visible، بدون ellipsis/line-clamp) کامل نمایش داده می‌شوند.
 * - ستون‌های شدت/وضعیت/عملیات با برچسب فارسی کامل بدون اسکرول افقی در دسترس هستند.
 * - در هر دو فایل منبع mobile-system.css و باندل تولیدی dist/app.bundle.css حضور دارد.
 */
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const REPO_ROOT = path.resolve(__dirname, '..');
const MOBILE_CSS_PATH = path.join(REPO_ROOT, 'public', 'css', 'mobile-system.css');
const APP_CSS_PATH = path.join(REPO_ROOT, 'public', 'css', 'app.css');
const BUNDLE_CSS_PATH = path.join(REPO_ROOT, 'public', 'dist', 'app.bundle.css');
const DIST_DIR = path.join(REPO_ROOT, 'public', 'dist');
const ORGCHART_JS_PATH = path.join(REPO_ROOT, 'public', 'js', 'views', 'dashboard', 'dashboard-orgchart.js');
const ERRORS_JS_PATH = path.join(REPO_ROOT, 'public', 'js', 'views', 'quality', 'fmea-errors.js');
const CHECKLISTS_JS_PATH = path.join(REPO_ROOT, 'public', 'js', 'views', 'quality', 'checklists-bank.js');
const WALKAROUNDS_JS_PATH = path.join(REPO_ROOT, 'public', 'js', 'views', 'quality', 'walkarounds-library.js');

function extractMaxWidth520Blocks(cssText) {
  const blocks = [];
  const re = /@media\s*\(\s*max-width\s*:\s*520px\s*\)\s*\{/g;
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

function stripMaxWidth520Blocks(cssText) {
  let out = '';
  let lastIndex = 0;
  const re = /@media\s*\(\s*max-width\s*:\s*520px\s*\)\s*\{/g;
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

describe('رگرسیون موبایل ۳۹۰×۸۴۴ (≤520px) سه جدول گزارش خطا، چک‌لیست‌ها و بازدید میدانی', () => {
  const mobileCss = fs.readFileSync(MOBILE_CSS_PATH, 'utf8');
  const bundleCss = fs.existsSync(BUNDLE_CSS_PATH) ? fs.readFileSync(BUNDLE_CSS_PATH, 'utf8') : '';
  const errorsJs = fs.readFileSync(ERRORS_JS_PATH, 'utf8');
  const checklistsJs = fs.readFileSync(CHECKLISTS_JS_PATH, 'utf8');
  const walkaroundsJs = fs.readFileSync(WALKAROUNDS_JS_PATH, 'utf8');

  const mobile520Block = extractMaxWidth520Blocks(mobileCss);
  const outside520Css = stripMaxWidth520Blocks(mobileCss);

  it('هر سه نمای JS دارای قلاب DOM دقیق و ساختار ۵ ستونه در .tbl-wrap > table هستند', () => {
    assert.match(errorsJs, /onchange="setErrFilter\(this\.value\)"/);
    assert.match(
      errorsJs,
      /<div class="tbl-wrap"><table>\s*<thead><tr><th>کد رهگیری<\/th><th>شرح خطا<\/th><th>شدت<\/th><th>وضعیت بررسی<\/th><th>عملیات<\/th><\/tr><\/thead>/
    );

    assert.match(checklistsJs, /id="chk_q"/);
    assert.match(
      checklistsJs,
      /<div class="tbl-wrap"><table>\s*<thead><tr><th>شماره<\/th><th>عنوان چک‌لیست<\/th><th>تناوب پایش<\/th><th>وضعیت<\/th><th>عملیات<\/th><\/tr><\/thead>/
    );

    assert.match(walkaroundsJs, /id="wa_q"/);
    assert.match(
      walkaroundsJs,
      /<div class="tbl-wrap"><table>\s*<thead><tr><th>عنوان بازدید<\/th><th>تاریخ<\/th><th>مصوبه‌ها<\/th><th>وضعیت<\/th><th>عملیات<\/th><\/tr><\/thead>/
    );
  });

  it('قواعد کارتی هر سه جدول فقط درون @media (max-width: 520px) هستند و دسکتاپ (>520px) دست‌نخورده است', () => {
    assert.ok(mobile520Block.length > 500, 'بلوک @media (max-width: 520px) در mobile-system.css یافت نشد');

    const selectors = [
      '.panel:has(select[onchange*="setErrFilter"])',
      '.panel:has(#chk_q)',
      '.panel:has(#wa_q)',
    ];
    for (const sel of selectors) {
      assert.ok(mobile520Block.includes(sel), `سلکتور ${sel} باید در بلوک <=520px باشد`);
      assert.equal(
        outside520Css.includes(sel),
        false,
        `سلکتور ${sel} نباید بیرون از @media (max-width: 520px) باشد تا دسکتاپ دست‌نخورده بماند`
      );
    }
  });

  it('در عرض ۳۹۰px هر سه جدول از min-width:580px آزاد، کارتی، بدون اسکرول افقی و بدون ستون چسبان مزاحم هستند', () => {
    assert.match(mobile520Block, /overflow-x\s*:\s*visible\s*!important/);
    assert.match(mobile520Block, /min-width\s*:\s*0\s*!important/);
    assert.match(mobile520Block, /max-width\s*:\s*100%\s*!important/);
    assert.match(mobile520Block, /thead[\s\S]*?display\s*:\s*none\s*!important/);
    assert.match(mobile520Block, /tbody[\s\S]*?display\s*:\s*flex\s*!important/);
    assert.match(mobile520Block, /flex-direction\s*:\s*column\s*!important/);
    assert.match(mobile520Block, /td:first-child[\s\S]*?position\s*:\s*static\s*!important/);
    assert.match(mobile520Block, /html\[data-theme="light"\][\s\S]*?td:first-child[\s\S]*?position\s*:\s*static\s*!important/);
  });

  it('متن شرح خطا و عناوین بدون بریدگی (white-space:normal، overflow:visible) و همه ستون‌های کلیدی با برچسب فارسی کامل هستند', () => {
    assert.match(mobile520Block, /white-space\s*:\s*normal\s*!important/);
    assert.match(mobile520Block, /overflow\s*:\s*visible\s*!important/);
    assert.match(mobile520Block, /text-overflow\s*:\s*clip\s*!important/);
    assert.match(mobile520Block, /overflow-wrap\s*:\s*anywhere\s*!important/);
    assert.equal(
      /text-overflow\s*:\s*ellipsis/.test(mobile520Block),
      false,
      'در نمای کارتی <=520px نباید هیچ بریدگی ellipsis روی متن وجود داشته باشد'
    );

    const requiredLabels = [
      'کد رهگیری',
      'شرح خطا',
      'شدت',
      'وضعیت بررسی',
      'عملیات',
      'شماره',
      'عنوان چک‌لیست',
      'تناوب پایش',
      'وضعیت',
      'عنوان بازدید',
      'تاریخ',
      'مصوبه‌ها',
    ];
    for (const lbl of requiredLabels) {
      assert.ok(
        mobile520Block.includes(`content: "${lbl}"`) || mobile520Block.includes(`content:"${lbl}"`),
        `برچسب فارسی «${lbl}» در نمای کارتی <=520px یافت نشد`
      );
    }
  });

  it('باندل تولیدی public/dist/app.bundle.css نیز شامل قواعد کارتی <=520px هر سه جدول است', () => {
    assert.ok(bundleCss.length > 0, 'فایل public/dist/app.bundle.css وجود ندارد — npm run build:frontend اجرا شود');
    const bundle520 = extractMaxWidth520Blocks(bundleCss);
    assert.ok(bundle520.includes('setErrFilter'), 'قواعد جدول گزارش خطا در app.bundle.css یافت نشد');
    assert.ok(bundle520.includes('#chk_q'), 'قواعد جدول چک‌لیست‌ها در app.bundle.css یافت نشد');
    assert.ok(bundle520.includes('#wa_q'), 'قواعد جدول بازدید میدانی در app.bundle.css یافت نشد');
    assert.ok(bundle520.includes('شرح خطا'), 'برچسب شرح خطا در app.bundle.css یافت نشد');
  });

  it('دکمه جزئیات ردیف (drowBtn) در هر سه جدول از inline SVG واضح با aria-label/aria-expanded استفاده می‌کند و وابسته به گلیف فونت نیست', () => {
    const orgchartJs = fs.readFileSync(ORGCHART_JS_PATH, 'utf8');
    assert.ok(errorsJs.includes('drowBtn('), 'جدول گزارش خطا باید از drowBtn استفاده کند');
    assert.ok(checklistsJs.includes('drowBtn('), 'جدول چک‌لیست‌ها باید از drowBtn استفاده کند');
    assert.ok(walkaroundsJs.includes('drowBtn('), 'جدول بازدیدهای مدیریتی باید از drowBtn استفاده کند');

    const drowSectionMatch = orgchartJs.match(/const DROW_CHEVRON_SVG[\s\S]*?function drowBtn\(id\)\{[\s\S]*?\n\}/);
    assert.ok(drowSectionMatch, 'تعریف DROW_CHEVRON_SVG، toggleDrow و drowBtn در dashboard-orgchart.js یافت نشد');
    const drowSection = drowSectionMatch[0];

    assert.match(drowSection, /<svg[^>]*class="drow-chev"[^>]*>/);
    assert.match(drowSection, /<path[^>]*stroke="currentColor"/);
    assert.match(drowSection, /type="button"/);
    assert.match(drowSection, /class="tgl drow-t"/);
    assert.match(drowSection, /aria-expanded="false"/);
    assert.match(drowSection, /aria-controls="/);
    assert.match(drowSection, /aria-label="نمایش جزئیات بیشتر"/);
    assert.match(drowSection, /classList\.toggle\('is-open',\s*!hidden\)/);
    assert.match(drowSection, /setAttribute\('aria-expanded'/);
    assert.equal(drowSection.includes('▾') || drowSection.includes('▴'), false, 'drowBtn/toggleDrow نباید به گلیف فونت ▾/▴ وابسته باشد');
    assert.equal(drowSection.includes('b.textContent'), false, 'toggleDrow نباید SVG داخلی را با textContent پاک کند');
  });

  it('استایل دکمه جزئیات (.tgl.drow-t) روی دسکتاپ، نمای کارتی <=520px و هر دو تم تیره/روشن کنتراست، پس‌زمینه و حاشیه واضح دارد', () => {
    const appCss = fs.readFileSync(APP_CSS_PATH, 'utf8');
    assert.match(appCss, /\.tgl\.drow-t\{[^}]*display\s*:\s*inline-flex[^}]*background\s*:\s*rgba\([^)]+\)[^}]*border\s*:\s*1\.5px solid[^}]*color\s*:\s*#fff8e2/);
    assert.match(appCss, /\.tgl\.drow-t\s+\.drow-chev\{[^}]*width\s*:\s*15px[^}]*height\s*:\s*15px/);
    assert.match(appCss, /\.tgl\.drow-t\.is-open\s+\.drow-chev[^}]*transform\s*:\s*rotate\(180deg\)/);
    assert.match(appCss, /html\[data-theme="light"\]\s+\.tgl\.drow-t\{[^}]*background\s*:\s*#f8f3e3[^}]*border-color\s*:\s*#8a6b12[^}]*color\s*:\s*#3d2b02/);

    assert.ok(mobile520Block.includes('.tgl.drow-t'), 'قواعد موبایل <=520px برای .tgl.drow-t در mobile-system.css یافت نشد');
    assert.match(mobile520Block, /\.panel:has\(select\[onchange\*="setErrFilter"\]\)[\s\S]*?\.tgl\.drow-t/);
    assert.match(mobile520Block, /\.panel:has\(#chk_q\)[\s\S]*?\.tgl\.drow-t/);
    assert.match(mobile520Block, /\.panel:has\(#wa_q\)[\s\S]*?\.tgl\.drow-t/);
    assert.match(mobile520Block, /html\[data-theme="light"\][\s\S]*?\.tgl\.drow-t[\s\S]*?border-color\s*:\s*#8a6b12/);
  });

  it('باندل‌های تولیدی public/dist شامل استایل و مارکاپ SVG دکمه جزئیات هستند', () => {
    assert.ok(bundleCss.includes('.tgl.drow-t'), 'قواعد .tgl.drow-t در public/dist/app.bundle.css یافت نشد');
    assert.ok(bundleCss.includes('.drow-chev'), 'قواعد .drow-chev در public/dist/app.bundle.css یافت نشد');
    const distJsFiles = fs.existsSync(DIST_DIR)
      ? fs.readdirSync(DIST_DIR).filter((f) => f.endsWith('.js'))
      : [];
    const allDistJs = distJsFiles.map((f) => fs.readFileSync(path.join(DIST_DIR, f), 'utf8')).join('\n');
    if (allDistJs.includes('drowBtn')) {
      assert.ok(allDistJs.includes('drow-chev'), 'SVG دکمه جزئیات (drow-chev) در باندل‌های JS تولیدی یافت نشد');
      assert.ok(allDistJs.includes('aria-expanded="false"'), 'ویژگی aria-expanded در باندل‌های JS تولیدی یافت نشد');
    }
  });
});

describe('رگرسیون هدر همه صفحات: مهار انتخاب‌گر سال (.ysel) داخل قاب بدون بریدگی/هم‌پوشانی با سنجاق (★ +) و بدون سرریز ۳۹۰px', () => {
  const LIGHT_CSS_PATH = path.join(REPO_ROOT, 'public', 'css', 'clinical-light.css');
  const ROUTER_JS_PATH = path.join(REPO_ROOT, 'public', 'js', 'core', '08-router-routes.js');
  const lightCss = fs.readFileSync(LIGHT_CSS_PATH, 'utf8');
  const routerJs = fs.readFileSync(ROUTER_JS_PATH, 'utf8');
  const bundleCss = fs.existsSync(BUNDLE_CSS_PATH) ? fs.readFileSync(BUNDLE_CSS_PATH, 'utf8') : '';

  it('مارکاپ هدر شامل .scut (دکمه سنجاق ★ +) و .ysel (انتخاب‌گر سال) به‌عنوان فرزندان هم‌تراز .top.g است', () => {
    assert.match(routerJs, /<div class="scut" id="scut"><\/div>/);
    assert.match(routerJs, /<div class="ysel"><label>سال<\/label>\$\{yearSelectHtml\(\)\}<\/div>/);
    assert.match(routerJs, /scut-add[^>]*>★ \+<\/button>/);
  });

  it('در دسکتاپ (>=768px) هدر (.top.g)، نوار جستجو (.gsearch)، سنجاق‌ها (.scut) و انتخاب‌گر سال (.ysel) بدون سرریز و هم‌پوشانی مهار شده‌اند', () => {
    assert.match(lightCss, /\.top,\s*\.top\.g\s*\{[^}]*max-width\s*:\s*100%\s*!important[^}]*min-width\s*:\s*0\s*!important/);
    assert.match(lightCss, /\.top\s+\.gsearch,\s*\.top\.g\s+\.gsearch\s*\{[^}]*min-width\s*:\s*120px\s*!important/);
    assert.match(lightCss, /\.top\s+\.scut,\s*\.top\.g\s+\.scut\s*\{[^}]*min-width\s*:\s*0\s*!important[^}]*overflow-x\s*:\s*auto\s*!important/);
    assert.match(lightCss, /\.top\s+\.ysel,\s*\.top\.g\s+\.ysel\s*\{[^}]*flex\s*:\s*0 0 auto\s*!important[^}]*width\s*:\s*auto\s*!important[^}]*overflow\s*:\s*hidden\s*!important/);
  });

  it('select داخلی .ysel در حالت روشن از width:100% و border/min-height سراسری آزاد شده تا از قاب بریده نشود و روی ★ + نیفتد', () => {
    assert.match(
      lightCss,
      /html\[data-theme="light"\]\s+\.top\.g\s+\.ysel\s+select\s*\{[^}]*width\s*:\s*auto\s*!important[^}]*min-width\s*:\s*0\s*!important[^}]*min-height\s*:\s*0\s*!important[^}]*border\s*:\s*none\s*!important[^}]*background\s*:\s*transparent\s*!important/
    );
    assert.match(lightCss, /@media\s*\(\s*max-width\s*:\s*640px\s*\)\s*\{[\s\S]*?overflow-x\s*:\s*clip/);
  });

  it('باندل تولیدی public/dist/app.bundle.css نیز شامل قواعد مهار انتخاب‌گر سال و نوار سنجاق است', () => {
    assert.ok(bundleCss.length > 0, 'فایل public/dist/app.bundle.css وجود ندارد — npm run build:frontend اجرا شود');
    assert.match(bundleCss, /\.top\.g\s+\.scut\s*\{[^}]*min-width\s*:\s*0\s*!important/);
    assert.match(bundleCss, /\.top\.g\s+\.ysel\s*\{[^}]*width\s*:\s*auto\s*!important[^}]*overflow\s*:\s*hidden\s*!important/);
    assert.match(bundleCss, /html\[data-theme="light"\]\s+\.top\.g\s+\.ysel\s+select\s*\{[^}]*width\s*:\s*auto\s*!important[^}]*border\s*:\s*none\s*!important/);
  });
});

describe('رگرسیون دسکتاپ صفحه شاخص‌ها (#indicator_slides): قرص‌های دسته‌بندی بدون سرریز و زیرمتن کارت آماری بدون بریدگی', () => {
  const INDICATOR_CSS_PATH = path.join(REPO_ROOT, 'public', 'css', 'indicator-slides.css');
  const LIGHT_CSS_PATH = path.join(REPO_ROOT, 'public', 'css', 'clinical-light.css');
  const indicatorCss = fs.readFileSync(INDICATOR_CSS_PATH, 'utf8');
  const lightCss = fs.readFileSync(LIGHT_CSS_PATH, 'utf8');
  const bundleCss = fs.existsSync(BUNDLE_CSS_PATH) ? fs.readFileSync(BUNDLE_CSS_PATH, 'utf8') : '';

  it('نوار قرص‌های دسته‌بندی (.islide-sections-bar) با flex-wrap:wrap و مهار عرض داخل قاب می‌ماند و سرریز نمی‌کند', () => {
    assert.match(indicatorCss, /\.islide-container\s*\{[^}]*max-width\s*:\s*100%[^}]*min-width\s*:\s*0/);
    assert.match(indicatorCss, /\.islide-sections-bar\s*\{[^}]*display\s*:\s*flex[^}]*flex-wrap\s*:\s*wrap[^}]*max-width\s*:\s*100%[^}]*min-width\s*:\s*0/);
    assert.match(indicatorCss, /\.islide-sec-tab\s*\{[^}]*max-width\s*:\s*100%/);
  });

  it('زیرمتن و عنوان کارت‌های آماری شاخص‌ها (.islide-kpi-card .kpi-sub) بدون nowrap/ellipsis و با شکست خط کامل نمایش داده می‌شود', () => {
    const kpiSubMatch = indicatorCss.match(/\.islide-kpi-card\s+\.kpi-sub\s*\{[^}]*\}/);
    assert.ok(kpiSubMatch, 'قواعد .islide-kpi-card .kpi-sub در indicator-slides.css یافت نشد');
    const kpiSubRule = kpiSubMatch[0];
    assert.match(kpiSubRule, /white-space\s*:\s*normal/);
    assert.match(kpiSubRule, /overflow\s*:\s*visible/);
    assert.match(kpiSubRule, /flex-wrap\s*:\s*wrap/);
    assert.equal(/white-space\s*:\s*nowrap/.test(kpiSubRule), false, '.kpi-sub نباید white-space:nowrap داشته باشد');
    assert.equal(/text-overflow\s*:\s*ellipsis/.test(kpiSubRule), false, '.kpi-sub نباید text-overflow:ellipsis داشته باشد');
    assert.match(indicatorCss, /\.islide-kpi-card\s+\.kpi-sub\s*>\s*\*\s*\{[^}]*min-width\s*:\s*0/);
    assert.match(indicatorCss, /\.islide-kpi-summary-row\s*\{[^}]*minmax\(280px,\s*1fr\)/);
  });

  it('اصلاح کنتراست تیتر و نشان بالای پنل شاخص‌ها در حالت روشن دست‌نخورده و در باندل تولیدی همراه با اصلاح جدید حضور دارد', () => {
    assert.match(lightCss, /html\[data-theme="light"\]\s+\.islide-topbar\s+\.islide-badge-chip\s*\{[^}]*color\s*:\s*#0f3b66/);
    assert.match(lightCss, /html\[data-theme="light"\]\s+\.islide-topbar\s+\.islide-page-title\s*\{[^}]*color\s*:\s*#0f172a/);
    assert.ok(bundleCss.length > 0, 'فایل public/dist/app.bundle.css وجود ندارد');
    assert.match(bundleCss, /\.islide-sections-bar\s*\{[^}]*flex-wrap\s*:\s*wrap/);
    assert.match(bundleCss, /\.islide-kpi-card\s+\.kpi-sub\s*\{[^}]*white-space\s*:\s*normal[^}]*flex-wrap\s*:\s*wrap/);
  });
});
