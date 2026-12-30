'use strict';

/**
 * تست رگرسیون واکنش‌گرایی جدول «ابلاغیه و دستور» در موبایل (≤480px، نمای ۳۹۰×۸۴۴)
 * - فقط جدول ابلاغیه/دستور در عرض ≤480px به چیدمان کارتی/انباشته بدون اسکرول افقی تبدیل می‌شود.
 * - دسکتاپ (>480px) بدون هیچ قاعده مزاحمی دست‌نخورده می‌ماند.
 * - عنوان کامل و خوانا بدون بریدگی نمایش داده می‌شود و ستون‌های فرستنده، تاریخ، وضعیت و اقدام قابل دیدن و لمس هستند.
 * - برای هر دو سمت مدیر بهبود کیفیت و مدیر پرستاری و در هر دو فایل منبع CSS و باندل تولیدی بررسی می‌شود.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const VIEW_PATH = path.join(ROOT, 'public/js/views/collaboration/directives-view.js');
const LIGHT_CSS_PATH = path.join(ROOT, 'public/css/clinical-light.css');
const BUNDLE_CSS_PATH = path.join(ROOT, 'public/dist/app.bundle.css');
const BUNDLE_JS_PATH = path.join(ROOT, 'public/dist/app.bundle.js');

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

async function renderDirectivesForRole(roleCode, roleTitle) {
  const dom = {};
  const makeEl = (id) => ({
    id,
    innerHTML: '',
    textContent: '',
    style: { display: '' },
    onclick: null,
    addEventListener: () => {},
    querySelectorAll: () => [],
  });
  const getEl = (id) => dom[id] || (dom[id] = makeEl(id));

  const longTitle = 'ابلاغیه پایش ماهانه بهداشت دست، کنترل عفونت و ارزیابی ایمنی بیمار در تمامی بخش‌های بستری و ویژه (نمونه)';

  const sandbox = {
    window: {},
    $: getEl,
    document: {
      getElementById: (id) => dom[id] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    S: {
      user: {
        id: `user-${roleCode}`,
        role_code: roleCode,
        role_title: roleTitle,
        permissions: ['manage_directives'],
      },
    },
    esc: escHtml,
    fa: toFaDigits,
    faDateISO: (d) => String(d || ''),
    faDateTime: (d) => String(d || ''),
    ic: () => '',
    toast: () => {},
    API: {
      get: async () => ({
        received: [
          {
            id: 'dir-rec-1',
            category: 'announcement',
            priority: 'urgent',
            title: longTitle,
            sender_name: 'ریاست بیمارستان',
            created_at: '2026-12-20',
            deadline: '1405/10/25',
            is_read: 0,
            acknowledged_at: null,
          },
          {
            id: 'dir-rec-2',
            category: 'directive',
            priority: 'normal',
            title: 'دستورالعمل مستندسازی تحویل شیفت پرستاری و گزارش خطاهای ایمنی',
            sender_name: 'دفتر بهبود کیفیت',
            created_at: '2026-12-18',
            is_read: 1,
            acknowledged_at: '2026-12-19T08:30:00Z',
            ack_note: 'متوجه شدم',
          },
        ],
        sent: [
          {
            id: 'dir-sent-1',
            category: 'directive',
            title: 'ابلاغیه تکمیل چک‌لیست ایمنی پیش از هر شیفت کاری',
            audience_size: 12,
            read_count: 9,
            ack_count: 7,
            created_at: '2026-12-15',
          },
        ],
        unread: 1,
        roles: [{ code: 'head_nurse', title_fa: 'سرپرستار', users: 6 }],
        forms: [],
      }),
    },
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(VIEW_PATH, 'utf8'), ctx, { filename: 'directives-view.js' });
  ctx.renderDirectives();
  await new Promise((r) => setImmediate(r));
  return { html: dom.content.innerHTML, longTitle };
}

describe('تست رگرسیون جدول ابلاغیه و دستور در موبایل (≤480px)', () => {
  const lightCss = fs.readFileSync(LIGHT_CSS_PATH, 'utf8');
  const mobile480 = extractMaxWidth480Blocks(lightCss);
  const outside480 = stripMaxWidth480Blocks(lightCss);

  it('تست رندر جدول دریافتی و صادرشده برای مدیر بهبود کیفیت و مدیر پرستاری با برچسب‌های کامل و عنوان بدون بریدگی', async () => {
    const roles = [
      ['quality_manager', 'مدیر بهبود کیفیت'],
      ['matron', 'مدیر پرستاری'],
    ];

    for (const [code, title] of roles) {
      const { html, longTitle } = await renderDirectivesForRole(code, title);

      assert.ok(html.includes('class="tblwrap dir-tblwrap dir-rec-wrap"'), `کلاس پوشش جدول دریافتی برای ${title} وجود ندارد`);
      assert.ok(html.includes('class="tbl dir-tbl dir-rec-tbl"'), `کلاس جدول دریافتی برای ${title} وجود ندارد`);
      assert.ok(html.includes('class="tblwrap dir-tblwrap dir-sent-wrap"'), `کلاس پوشش جدول صادرشده برای ${title} وجود ندارد`);
      assert.ok(html.includes('class="tbl dir-tbl dir-sent-tbl"'), `کلاس جدول صادرشده برای ${title} وجود ندارد`);
      assert.ok(html.includes(longTitle), `عنوان کامل ابلاغیه برای ${title} نباید کوتاه یا بریده شود`);

      for (const lbl of ['نوع', 'عنوان', 'فرستنده', 'تاریخ', 'وضعیت', 'اقدام']) {
        assert.ok(html.includes(`data-label="${lbl}"`), `برچسب data-label="${lbl}" در جدول دریافتی برای ${title} یافت نشد`);
      }
      for (const lbl of ['سین (خوانده)', 'جوابیه', 'پیشرفت']) {
        assert.ok(html.includes(`data-label="${lbl}"`), `برچسب data-label="${lbl}" در جدول صادرشده برای ${title} یافت نشد`);
      }

      assert.ok(html.includes('type="button" class="btn btn-o btn-sm" data-open="dir-rec-1"'), 'دکمه اقدام قابل لمس برای ابلاغیه جدید وجود ندارد');
      assert.ok(html.includes('id="dirForm" style="display:none"'), 'فرم مخفی صدور ابلاغیه باید در حالت فهرست پنهان بماند تا بنر راهنمای فرم ظاهر نشود');
    }
  });

  it('تست انحصار قواعد کارتی جدول ابلاغیه به @media (max-width: 480px) و دست‌نخورده ماندن دسکتاپ', () => {
    assert.ok(mobile480.length > 400, 'بلوک @media (max-width: 480px) برای جدول ابلاغیه در clinical-light.css یافت نشد');

    for (const sel of ['.dir-tblwrap', '.dir-rec-tbl', '.dir-sent-tbl']) {
      assert.ok(mobile480.includes(sel), `سلکتور ${sel} باید داخل @media (max-width: 480px) باشد`);
      assert.equal(outside480.includes(sel), false, `سلکتور ${sel} نباید بیرون از @media (max-width: 480px) باشد تا دسکتاپ هیچ تغییری نکند`);
    }
  });

  it('تست حذف عرض اجباری، خنثی‌سازی ستون چسبان، شکستن کامل متن عنوان و قابلیت لمس دکمه اقدام در ۳۹۰px', () => {
    assert.match(mobile480, /overflow-x\s*:\s*visible\s*!important/);
    assert.match(mobile480, /min-width\s*:\s*0\s*!important/);
    assert.match(mobile480, /max-width\s*:\s*100%\s*!important/);
    assert.match(mobile480, /thead\s*\{[^}]*display\s*:\s*none\s*!important/);
    assert.match(mobile480, /tbody\s*\{[^}]*display\s*:\s*flex\s*!important[^}]*flex-direction\s*:\s*column\s*!important/);
    assert.match(mobile480, /td:first-child[\s\S]*?position\s*:\s*static\s*!important/);
    assert.match(mobile480, /html\[data-theme="light"\][\s\S]*?tr:hover\s*>\s*td:first-child[\s\S]*?position\s*:\s*static\s*!important/);
    assert.match(mobile480, /white-space\s*:\s*normal\s*!important/);
    assert.match(mobile480, /overflow\s*:\s*visible\s*!important/);
    assert.match(mobile480, /text-overflow\s*:\s*clip\s*!important/);
    assert.match(mobile480, /overflow-wrap\s*:\s*anywhere\s*!important/);
    assert.equal(/text-overflow\s*:\s*ellipsis/.test(mobile480), false, 'در چیدمان موبایل جدول ابلاغیه نباید بریدگی ellipsis وجود داشته باشد');
    assert.match(mobile480, /td:nth-child\(6\)\s+\.btn\s*\{[^}]*width\s*:\s*100%\s*!important[^}]*min-height\s*:\s*40px\s*!important/);

    for (const lbl of ['نوع', 'عنوان', 'فرستنده', 'تاریخ', 'وضعیت', 'اقدام', 'سین (خوانده)', 'جوابیه', 'پیشرفت']) {
      assert.ok(
        mobile480.includes(`content: "${lbl}"`) || mobile480.includes(`content:"${lbl}"`),
        `برچسب فارسی «${lbl}» در قواعد ≤480px جدول ابلاغیه یافت نشد`
      );
    }
  });

  it('تست حضور اصلاح در باندل‌های تولیدی و حفظ سلامت داشبورد و دکمه حالت تیره', () => {
    assert.ok(fs.existsSync(BUNDLE_CSS_PATH), 'فایل public/dist/app.bundle.css وجود ندارد');
    assert.ok(fs.existsSync(BUNDLE_JS_PATH), 'فایل public/dist/app.bundle.js وجود ندارد');

    const bundleCss = fs.readFileSync(BUNDLE_CSS_PATH, 'utf8');
    const bundle480 = extractMaxWidth480Blocks(bundleCss);
    const bundleJs = fs.readFileSync(BUNDLE_JS_PATH, 'utf8');

    assert.ok(bundle480.includes('.dir-tblwrap'), 'قواعد .dir-tblwrap در public/dist/app.bundle.css یافت نشد');
    assert.ok(bundle480.includes('.dir-rec-tbl'), 'قواعد .dir-rec-tbl در public/dist/app.bundle.css یافت نشد');
    assert.ok(bundle480.includes('فرستنده') && bundle480.includes('اقدام'), 'برچسب ستون‌های جدول دریافتی در باندل CSS یافت نشد');
    assert.ok(bundleJs.includes('dir-tblwrap dir-rec-wrap'), 'مارکاپ جدول واکنش‌گرا در public/dist/app.bundle.js یافت نشد');

    // حفظ بخش‌های سالم قبلی: جدول کارتی داشبورد و دکمه شناور حالت تیره
    assert.ok(bundleCss.includes('#gen6ExecPanel ~ .panel.g > .pbody > .tbl-wrap'), 'قواعد واکنش‌گرای جدول داشبورد در باندل CSS آسیب دیده است');
    assert.ok(bundleCss.includes('body.app-shell .syn-theme-fab'), 'قواعد دکمه شناور حالت تیره در باندل CSS آسیب دیده است');
  });
});
