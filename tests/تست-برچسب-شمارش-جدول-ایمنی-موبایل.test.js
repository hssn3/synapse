'use strict';

/**
 * تست رگرسیون نمایش برچسب شمارش «نمایش X از Y» جدول سنجه‌های ایمنی بیمار در موبایل (≤480px، نمای ۳۹۰×۸۴۴)
 * - برچسب شمارش در رندر داشبورد به‌صورت کاملاً پویا از شمارش واقعی ردیف‌های نمایش‌داده‌شده و کل موارد محاسبه می‌شود.
 * - در عرض ≤480px نوار ابزار جدول ایمنی (.dash-safety-bar) و برچسب شمارش (#dashSafetyCount / .dash-safety-count)
 *   قابل مشاهده، راست‌چین، خوانا با کنتراست مناسب تم روشن/تیره و بدون سرریز افقی در ۳۹۰px هستند.
 * - قواعد جدید صرفاً داخل @media (max-width: 480px) قرار دارند و دسکتاپ، جست‌وجوی سراسری موبایل و جدول ابلاغیه دست‌نخورده می‌مانند.
 * - در باندل تولیدی (app.bundle.css و app.bundle.js) قواعد نمایش برچسب پس از mobile-system.css و mobile-stack.css قرار می‌گیرند.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const LIGHT_CSS_PATH = path.join(ROOT, 'public/css/clinical-light.css');
const DASH_JS_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-divisions.js');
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

function extractSafetyRendererSnippet(jsText) {
  const startIdx = jsText.indexOf('const DASH_SAFETY_DEFAULT_LIMIT = 10;');
  assert.ok(startIdx >= 0, 'ثابت DASH_SAFETY_DEFAULT_LIMIT در dashboard-divisions.js یافت نشد');
  const fnIdx = jsText.indexOf('function renderDashSafetyPendingSection', startIdx);
  assert.ok(fnIdx >= 0, 'تابع renderDashSafetyPendingSection در dashboard-divisions.js یافت نشد');
  const braceStart = jsText.indexOf('{', fnIdx);
  let depth = 1;
  let i = braceStart + 1;
  while (i < jsText.length && depth > 0) {
    if (jsText[i] === '{') depth += 1;
    else if (jsText[i] === '}') depth -= 1;
    i += 1;
  }
  return jsText.slice(startIdx, i);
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

describe('تست برچسب شمارش جدول سنجه‌های ایمنی بیمار در موبایل (≤480px)', () => {
  const lightCss = fs.readFileSync(LIGHT_CSS_PATH, 'utf8');
  const dashJs = fs.readFileSync(DASH_JS_PATH, 'utf8');
  const mobile480 = extractMaxWidth480Blocks(lightCss);
  const outside480 = stripMaxWidth480Blocks(lightCss);

  it('تست محاسبه پویا و دقیق برچسب «نمایش X از Y» بدون مقدار سخت‌کدشده', () => {
    const snippet = extractSafetyRendererSnippet(dashJs);
    const sandbox = {
      statusOf: (id) => (Number(id) % 2 === 0 ? 'partial' : 'not_reviewed'),
      fixText: (s) => String(s || ''),
      esc: escHtml,
      fa: toFaDigits,
      ROLE_FA: { quality_manager: 'مدیر بهبود کیفیت' },
    };
    vm.runInNewContext(snippet, sandbox);
    assert.equal(typeof sandbox.renderDashSafetyPendingSection, 'function');

    const makeItems = (count) =>
      Array.from({ length: count }, (_, idx) => ({
        id: idx + 1,
        code: `PS-${idx + 1}`,
        statement: `تست سنجه ایمنی شماره ${idx + 1}`,
        responsible_role: 'quality_manager',
        patient_safety_flag: 1,
      }));

    const html37Default = sandbox.renderDashSafetyPendingSection(makeItems(37), false);
    assert.ok(html37Default.includes('id="dashSafetyCount"'), 'شناسه #dashSafetyCount در خروجی وجود ندارد');
    assert.ok(html37Default.includes('نمایش ۱۰ از ۳۷'), 'برچسب «نمایش ۱۰ از ۳۷» برای ۳۷ مورد تولید نشد');
    assert.ok(html37Default.includes('مشاهده همه (۳۷)'), 'دکمه مشاهده همه با شمارش واقعی تولید نشد');
    const tbody37Default = html37Default.split('<tbody>')[1] || '';
    assert.equal((tbody37Default.match(/<tr>/g) || []).length, 10, 'در حالت پیش‌فرض باید دقیقاً ۱۰ ردیف نمایش داده شود');

    const html37All = sandbox.renderDashSafetyPendingSection(makeItems(37), true);
    assert.ok(html37All.includes('نمایش ۳۷ از ۳۷'), 'در حالت مشاهده همه باید «نمایش ۳۷ از ۳۷» نمایش داده شود');
    const tbody37All = html37All.split('<tbody>')[1] || '';
    assert.equal((tbody37All.match(/<tr>/g) || []).length, 37, 'در حالت مشاهده همه باید تمام ۳۷ ردیف نمایش داده شوند');

    const html6 = sandbox.renderDashSafetyPendingSection(makeItems(6), false);
    assert.ok(html6.includes('نمایش ۶ از ۶'), 'شمارش پویا برای ۶ مورد باید «نمایش ۶ از ۶» باشد');
    assert.equal(html6.includes('dashSafetyToggleAll'), false, 'برای کمتر از ۱۰ مورد نباید دکمه مشاهده همه ظاهر شود');

    const html0 = sandbox.renderDashSafetyPendingSection([], false);
    assert.ok(html0.includes('همه سنجه‌های ایمنی بیمار تکمیل شده‌اند'), 'پیام حالت خالی باید نمایش داده شود');
  });

  it('تست قواعد نمایش، راست‌چین، کنتراست و نبود سرریز افقی برچسب شمارش در ≤480px', () => {
    assert.match(
      mobile480,
      /#dashSafetyPendingPanel\s+#dashSafetyPendingBody\s+\.dash-safety-bar\s*\{[^}]*display\s*:\s*flex\s*!important[^}]*visibility\s*:\s*visible\s*!important[^}]*opacity\s*:\s*1\s*!important/
    );
    assert.match(
      mobile480,
      /#dashSafetyPendingPanel\s+#dashSafetyPendingBody\s+\.dash-safety-bar\s*\{[^}]*flex-direction\s*:\s*column\s*!important[^}]*width\s*:\s*100%\s*!important[^}]*max-width\s*:\s*100%\s*!important[^}]*direction\s*:\s*rtl\s*!important[^}]*text-align\s*:\s*right\s*!important/
    );
    assert.match(
      mobile480,
      /#dashSafetyPendingPanel\s+#dashSafetyPendingBody\s+\.dash-safety-bar\s+#dashSafetyCount[\s\S]*?\{[^}]*display\s*:\s*inline-flex\s*!important[^}]*visibility\s*:\s*visible\s*!important[^}]*opacity\s*:\s*1\s*!important[^}]*max-width\s*:\s*100%\s*!important[^}]*direction\s*:\s*rtl\s*!important[^}]*text-align\s*:\s*right\s*!important[^}]*white-space\s*:\s*normal\s*!important[^}]*overflow\s*:\s*visible\s*!important/
    );
    assert.ok(
      mobile480.includes('html[data-theme="light"] #dashSafetyPendingPanel #dashSafetyPendingBody .dash-safety-bar #dashSafetyCount'),
      'استایل کنتراست تم روشن برای برچسب شمارش جدول ایمنی موبایل یافت نشد'
    );
  });

  it('تست دست‌نخورده ماندن دسکتاپ، جست‌وجوی سراسری موبایل، جدول ابلاغیه و دکمه حالت تیره', () => {
    assert.equal(
      outside480.includes('#dashSafetyPendingPanel'),
      false,
      'قواعد موبایلی #dashSafetyPendingPanel نباید بیرون از @media (max-width: 480px) قرار بگیرند'
    );
    assert.equal(
      outside480.includes('#dashSafetyCount'),
      false,
      'قواعد موبایلی #dashSafetyCount نباید بیرون از @media (max-width: 480px) قرار بگیرند'
    );
    assert.ok(mobile480.includes('.top.g .gsearch input#gsq'), 'قواعد جست‌وجوی سراسری موبایل نباید آسیب دیده باشد');
    assert.ok(mobile480.includes('.dir-tblwrap'), 'قواعد جدول ابلاغیه موبایل نباید آسیب دیده باشد');
    assert.ok(lightCss.includes('body.app-shell .syn-theme-fab'), 'قواعد دکمه حالت تیره نباید آسیب دیده باشد');
  });

  it('تست حضور و ترتیب درست قواعد در باندل تولیدی (app.bundle.css و app.bundle.js)', () => {
    assert.ok(fs.existsSync(BUNDLE_CSS_PATH), 'فایل public/dist/app.bundle.css وجود ندارد');
    assert.ok(fs.existsSync(BUNDLE_JS_PATH), 'فایل public/dist/app.bundle.js وجود ندارد');

    const bundleCss = fs.readFileSync(BUNDLE_CSS_PATH, 'utf8');
    const bundleJs = fs.readFileSync(BUNDLE_JS_PATH, 'utf8');
    const bundle480 = extractMaxWidth480Blocks(bundleCss);

    const mobileSysIdx = bundleCss.indexOf('.top .gsearch, .scut');
    const mobileStackIdx = bundleCss.indexOf('.top .gsearch, .top .scut, .top .uchip');
    const safetyCountIdx = bundleCss.lastIndexOf('#dashSafetyPendingPanel #dashSafetyPendingBody .dash-safety-bar #dashSafetyCount');

    assert.ok(mobileSysIdx >= 0, 'قواعد mobile-system.css در باندل یافت نشد');
    assert.ok(mobileStackIdx >= 0, 'قواعد mobile-stack.css در باندل یافت نشد');
    assert.ok(
      safetyCountIdx > mobileSysIdx && safetyCountIdx > mobileStackIdx,
      'قواعد نمایش برچسب شمارش جدول ایمنی موبایل باید پس از mobile-system.css و mobile-stack.css در باندل قرار بگیرند'
    );
    assert.ok(
      bundle480.includes('#dashSafetyPendingPanel #dashSafetyPendingBody .dash-safety-bar #dashSafetyCount'),
      'قواعد #dashSafetyCount درون @media (max-width: 480px) در باندل CSS یافت نشد'
    );
    assert.ok(bundle480.includes('.top.g .gsearch input#gsq'), 'جست‌وجوی سراسری موبایل در باندل CSS حفظ نشده است');
    assert.ok(bundleJs.includes('renderDashSafetyPendingSection'), 'تابع renderDashSafetyPendingSection در باندل JS یافت نشد');
    assert.ok(bundleJs.includes('id="dashSafetyCount"'), 'برچسب #dashSafetyCount در باندل JS یافت نشد');
  });
});
