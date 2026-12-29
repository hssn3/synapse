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
const BUNDLE_CSS_PATH = path.join(REPO_ROOT, 'public', 'dist', 'app.bundle.css');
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
});
