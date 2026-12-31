'use strict';

/**
 * تست رگرسیون نمایش چکیده خلاصه بازدید در ردیف بسته جدول «بازدیدهای میدانی مدیریتی» (#walkarounds)
 * - نمایش خلاصه کوتاه و خوانا (۱ تا ۲ خط، بریده با …) در ردیف بسته دسکتاپ و موبایل ۳۹۰px
 * - عدم ایجاد فضای خالی یا متن خراب برای رکوردهای بدون خلاصه (null / '' / whitespace)
 * - حفظ جست‌وجو روی خلاصه در API و رابط کاربری، و حفظ کامل ساختار ۵ ستونه و قواعد موبایل
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const WA_JS_PATH = path.join(ROOT, 'public/js/views/quality/walkarounds-library.js');
const APP_CSS_PATH = path.join(ROOT, 'public/css/app.css');
const BUNDLE_CSS_PATH = path.join(ROOT, 'public/dist/app.bundle.css');
const BUNDLE_JS_PATH = path.join(ROOT, 'public/dist/app.bundle.js');

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function faDigits(n) {
  return String(n == null ? '' : n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

function loadWalkaroundsSandbox(walkarounds) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  const calls = [];
  let nextId = 1;

  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    document: { querySelectorAll: () => [] },
    S: {
      year: 1405,
      user: {
        id: 'u-qm-test',
        role_code: 'quality_control_manager',
        role_title: 'مدیر بهبود کیفیت',
        permissions: ['view_walkarounds', 'manage_walkarounds'],
      },
    },
    todayISO: () => '2026-12-31',
    todayJalali: () => ({ jy: 1405, jm: 10, jd: 10 }),
    API: {
      walkarounds: async (qs) => {
        calls.push(qs);
        return { walkarounds };
      },
      walkaroundSummary: async () => null,
    },
    esc: escHtml,
    fa: faDigits,
    ic: () => '',
    help: () => '',
    drowNext: () => nextId++,
    exBdg: () => '',
    faDateISO: (d) => String(d || '—'),
    drowBtn: (id) => `<button type="button" class="tgl drow-t" data-did="${id}"></button>`,
    drowRow: (id, cols, pairs) => `<tr class="drow hide" id="drow_${id}"><td colspan="${cols}">${pairs.join('')}</td></tr>`,
    exBanner: () => '',
    dp: (k, v) => (v ? `<span class="dpair"><span>${k}:</span><b>${v}</b></span>` : ''),
    toast: () => {},
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(WA_JS_PATH, 'utf8'), ctx, { filename: 'walkarounds-library.js' });
  return { ctx, dom, calls };
}

describe('تست رگرسیون چکیده خلاصه در ردیف بسته بازدیدها (#walkarounds)', () => {
  it('waSummaryExcerpt متن بلند را روی مرز کلمه با «…» کوتاه می‌کند و ورودی تهی را خالی برمی‌گرداند', () => {
    const { ctx } = loadWalkaroundsSandbox([]);

    assert.deepEqual({ ...ctx.waSummaryExcerpt(null) }, { full: '', text: '', truncated: false });
    assert.deepEqual({ ...ctx.waSummaryExcerpt(undefined) }, { full: '', text: '', truncated: false });
    assert.deepEqual({ ...ctx.waSummaryExcerpt('   \n\t  ') }, { full: '', text: '', truncated: false });

    const shortText = 'دمای یخچال‌ها کنترل شد و موارد ایمنی مطلوب بود.';
    const shortRes = ctx.waSummaryExcerpt(shortText);
    assert.equal(shortRes.truncated, false);
    assert.equal(shortRes.text, shortText);

    const longText =
      'مسیر تریاژ تا تخت بررسی شد.\n\nزمان تریاژ در محدوده‌ی استاندارد بود. دو مشاهده: نبود برچسب تاریخ روی ست‌های استریل در ترالی اورژانس، و شلوغی راهروی ورودی هنگام تعویض شیفت که نیازمند بازنگری فوری تیم مدیریت است.';
    const longRes = ctx.waSummaryExcerpt(longText);
    assert.equal(longRes.truncated, true);
    assert.ok(longRes.text.endsWith('…'), 'متن بلند باید با کاراکتر … ختم شود');
    assert.ok(longRes.text.length <= 116, `طول چکیده باید حداکثر ۱۱۶ نویسه باشد، شد: ${longRes.text.length}`);
    assert.equal(longRes.text.includes('\n'), false, 'خط جدید باید به فاصله ساده نرمال شود');
  });

  it('ردیف بسته چکیده خلاصه را نمایش می‌دهد، رکورد بدون خلاصه تگ خالی ندارد، و جست‌وجو روی خلاصه حفظ می‌شود', async () => {
    const longSummary =
      'دمای یخچال‌ها و سردخانه ثبت روزانه داشت. کارت سلامت پرسنل معتبر بود. دو مورد نیازمند پیگیری: نبود تفکیک مسیر ظروف تمیز و کثیف، و ناکافی بودن تهویه بخش شست‌وشو در شیفت عصر.';
    const shortSummary = 'بازدید ایمنی با حضور تیم مدیریت انجام شد و دو مصوبه پیگیری گردید.';

    const items = [
      {
        id: 'wa-long',
        title: 'بازدید میدانی مدیریتی — واحد تغذیه',
        department: 'تغذیه',
        visit_date: '2026-05-30',
        status: 'done',
        summary: longSummary,
        resolution_count: 2,
        resolution_done_count: 1,
      },
      {
        id: 'wa-short',
        title: 'بازدید میدانی مدیریتی — بخش اورژانس',
        department: 'اورژانس',
        visit_date: '2026-06-15',
        status: 'closed',
        summary: shortSummary,
        resolution_count: 1,
        resolution_done_count: 1,
      },
      {
        id: 'wa-empty',
        title: 'بازدید بدون خلاصه ۱',
        department: 'رادیولوژی',
        visit_date: '2026-07-01',
        status: 'planned',
        summary: '',
        resolution_count: 0,
        resolution_done_count: 0,
      },
      {
        id: 'wa-empty-2',
        title: 'بازدید بدون خلاصه ۲',
        department: 'دیالیز',
        visit_date: '2026-07-10',
        status: 'planned',
        summary: null,
        resolution_count: 0,
        resolution_done_count: 0,
      },
      {
        id: 'wa-spaces',
        title: 'بازدید با خلاصه فاصله‌دار',
        department: 'ICU',
        visit_date: '2026-07-15',
        status: 'planned',
        summary: '   \n  \t  ',
        resolution_count: 0,
        resolution_done_count: 0,
      },
    ];
    const before = JSON.parse(JSON.stringify(items));
    const { ctx, dom, calls } = loadWalkaroundsSandbox(items);

    await ctx.renderWalkarounds();
    const html = dom.content.innerHTML;

    const getRow = (title) => {
      const idx = html.indexOf(title);
      assert.notEqual(idx, -1, `ردیف «${title}» یافت نشد`);
      const start = html.lastIndexOf('<tr>', idx);
      const end = html.indexOf('</tr>', idx);
      return html.slice(start, end + 5);
    };

    const longRow = getRow('بازدید میدانی مدیریتی — واحد تغذیه');
    assert.ok(longRow.includes('class="wa-sum-excerpt"'), 'ردیف با خلاصه بلند باید عنصر .wa-sum-excerpt داشته باشد');
    assert.ok(longRow.includes('دمای یخچال‌ها و سردخانه ثبت روزانه داشت.'), 'شروع چکیده خلاصه باید در ردیف بسته دیده شود');
    assert.ok(longRow.includes('…</span>'), 'چکیده خلاصه بلند باید با «…» بریده شود');
    assert.ok(longRow.includes('<span class="tsub">بخش: تغذیه</span>'), 'برچسب بخش باید بدون تغییر بماند');

    const shortRow = getRow('بازدید میدانی مدیریتی — بخش اورژانس');
    assert.ok(shortRow.includes(`<span class="wa-sum-excerpt" data-wa-summary="1" title="${escHtml(shortSummary)}">${escHtml(shortSummary)}</span>`));

    for (const emptyTitle of ['بازدید بدون خلاصه ۱', 'بازدید بدون خلاصه ۲', 'بازدید با خلاصه فاصله‌دار']) {
      const r = getRow(emptyTitle);
      assert.equal(r.includes('wa-sum-excerpt'), false, `رکورد «${emptyTitle}» نباید تگ خالی .wa-sum-excerpt تولید کند`);
      assert.equal(r.includes('undefined'), false);
      assert.equal(r.includes('null'), false);
    }

    // جست‌وجو روی خلاصه باید پارامتر q را به API بفرستد
    dom.wa_q = { value: 'یخچال‌ها' };
    ctx.setWaFilter('q', 'یخچال‌ها');
    await new Promise((r) => setImmediate(r));
    assert.ok(
      calls.some((qs) => qs.includes('q=' + encodeURIComponent('یخچال‌ها'))),
      `فیلتر جست‌وجوی خلاصه باید پارامتر q را به API ارسال کند؛ تماس‌ها: ${JSON.stringify(calls)}`
    );

    assert.deepEqual(items, before, 'آبجکت‌های ورودی بازدیدها نباید تغییر کنند');
  });

  it('استایل .wa-sum-excerpt در app.css و باندل تولیدی دارای برش ۲ خطی، مهار عرض ۳۹۰px و کنتراست تم روشن است', () => {
    const appCss = fs.readFileSync(APP_CSS_PATH, 'utf8');
    assert.match(appCss, /\.wa-sum-excerpt\{[^}]*-webkit-line-clamp:2[^}]*overflow:hidden[^}]*text-overflow:ellipsis/);
    assert.match(appCss, /\.wa-sum-excerpt\{[^}]*overflow-wrap:anywhere[^}]*word-break:break-word/);
    assert.match(appCss, /html\[data-theme="light"\]\s+\.wa-sum-excerpt\{[^}]*color:#334155/);
    assert.match(appCss, /@media\(max-width:520px\)\{\.wa-sum-excerpt\{[^}]*max-width:100%[^}]*text-align:right/);

    assert.ok(fs.existsSync(BUNDLE_CSS_PATH), 'public/dist/app.bundle.css وجود ندارد');
    assert.ok(fs.existsSync(BUNDLE_JS_PATH), 'public/dist/app.bundle.js وجود ندارد');
    const bundleCss = fs.readFileSync(BUNDLE_CSS_PATH, 'utf8');
    const bundleJs = fs.readFileSync(BUNDLE_JS_PATH, 'utf8');
    assert.ok(bundleCss.includes('.wa-sum-excerpt'), 'استایل .wa-sum-excerpt در app.bundle.css وجود ندارد');
    assert.ok(bundleJs.includes('function waSummaryExcerpt('), 'تابع waSummaryExcerpt در app.bundle.js وجود ندارد');
    assert.ok(bundleJs.includes('class="wa-sum-excerpt"'), 'مارکاپ .wa-sum-excerpt در app.bundle.js وجود ندارد');
  });
});
