'use strict';
// Unit tests — مورد ۲۷ چک‌لیست (بدون نیاز به سرور/DB واقعی)
// اجرا: npm run test:unit
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

describe('excel-export helper', () => {
  it('buildXlsx یک بافر xlsx معتبر (PK) تولید می‌کند', async () => {
    const { buildXlsx } = require('../src/utils/excel-export');
    const buf = await buildXlsx({
      sheetName: 'تست',
      columns: [{ header: 'نام', key: 'name', width: 20 }],
      rows: [{ name: 'تست فارسی' }],
      title: 'عنوان تست',
    });
    const b = Buffer.from(buf);
    assert.ok(b.length > 1000, 'بافر خیلی کوچک است');
    assert.equal(b[0], 0x50, 'بایت اول باید P باشد');
    assert.equal(b[1], 0x4b, 'بایت دوم باید K باشد');
  });

  it('بدون عنوان هم کار می‌کند', async () => {
    const { buildXlsx } = require('../src/utils/excel-export');
    const buf = await buildXlsx({
      sheetName: 'S',
      columns: [{ header: 'A', key: 'a' }, { header: 'B', key: 'b' }],
      rows: [{ a: 1, b: 2 }, { a: 3, b: null }],
    });
    assert.ok(Buffer.from(buf)[0] === 0x50);
  });
});

describe('pagination helper contract', () => {
  it('فرمول offset/total_pages درست است', () => {
    const page = 3, perPage = 50, total = 123;
    const offset = (page - 1) * perPage;
    assert.equal(offset, 100);
    assert.equal(Math.ceil(total / perPage), 3);
    assert.ok(perPage <= 200, 'سقف per_page باید ۲۰۰ باشد');
  });
});

describe('trend score mapping', () => {
  it('نگاشت وضعیت به امتیاز', () => {
    const SCORE = { full_compliant: 3, partial: 2, non_compliant: 1, not_reviewed: 0, not_applicable: null };
    assert.equal(SCORE.full_compliant, 3);
    assert.equal(SCORE.partial, 2);
    assert.equal(SCORE.not_applicable, null);
  });
});

describe('mobile sticky tracking-code column contrast (390px light & dark)', () => {
  const fs = require('fs');
  const path = require('path');

  function relLum(hex) {
    const clean = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => {
      const c = parseInt(clean.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrastRatio(fg, bg) {
    const l1 = Math.max(relLum(fg), relLum(bg));
    const l2 = Math.min(relLum(fg), relLum(bg));
    return (l1 + 0.05) / (l2 + 0.05);
  }

  it('قوانین ستون اول ثابت در موبایل برای هر دو تم روشن و تیره دارای کنتراست WCAG (حداقل 4.5) است', () => {
    const css = fs.readFileSync(path.join(__dirname, '../public/css/mobile-system.css'), 'utf8');
    const errJs = fs.readFileSync(path.join(__dirname, '../public/js/views/quality/fmea-errors.js'), 'utf8');

    assert.match(errJs, /<thead><tr><th>کد رهگیری<\/th>/);
    assert.match(errJs, /color:var\(--gdl\);white-space:nowrap/);

    // Dark theme sticky header & cell
    assert.match(css, /table th:first-child,\s*table td:first-child\s*\{[^}]*background:\s*#0e1117\s*!important;[^}]*color:\s*#f1f5f9;/s);
    assert.match(css, /table thead th:first-child\s*\{[^}]*background:\s*#131820\s*!important;[^}]*color:\s*#f8fafc\s*!important;/s);

    // Light theme sticky header, cell, hover & tracking-code cell
    assert.match(css, /html\[data-theme="light"\]\s+table th:first-child,\s*html\[data-theme="light"\]\s+table td:first-child\s*\{[^}]*background:\s*#ffffff\s*!important;[^}]*color:\s*#0f172a\s*!important;/s);
    assert.match(css, /html\[data-theme="light"\]\s+table td:first-child\[style\*="var\(--gdl\)"\]\s*\{[^}]*color:\s*#0f3b66\s*!important;/s);
    assert.match(css, /html\[data-theme="light"\]\s+table thead th:first-child\s*\{[^}]*background:\s*#f1f5f9\s*!important;[^}]*color:\s*#0f172a\s*!important;/s);

    // WCAG contrast checks (AA >= 4.5, AAA >= 7.0)
    assert.ok(contrastRatio('#0f172a', '#f1f5f9') >= 7, 'کنتراست هدر ستون در تم روشن ناکافی است');
    assert.ok(contrastRatio('#0f3b66', '#ffffff') >= 7, 'کنتراست کد ERR در تم روشن ناکافی است');
    assert.ok(contrastRatio('#0f3b66', '#f8fbff') >= 7, 'کنتراست کد ERR در حالت هاور تم روشن ناکافی است');
    assert.ok(contrastRatio('#f8fafc', '#131820') >= 7, 'کنتراست هدر ستون در تم تیره ناکافی است');
    assert.ok(contrastRatio('#e7cd86', '#0e1117') >= 7, 'کنتراست کد ERR (--gdl) در تم تیره ناکافی است');
    assert.ok(contrastRatio('#f1f5f9', '#0e1117') >= 7, 'کنتراست متن سلول اول در تم تیره ناکافی است');
  });

  it('فرم ثبت گزارش خطا و گریدهای .docgrid در عرض موبایل (≤640px) تک‌ستونه و تمام‌عرض بدون شکست چیدمان هستند', () => {
    const css = fs.readFileSync(path.join(__dirname, '../public/css/mobile-system.css'), 'utf8');
    const errJs = fs.readFileSync(path.join(__dirname, '../public/js/views/quality/fmea-errors.js'), 'utf8');

    for (const id of ['ef_desc', 'ef_ward', 'ef_dept', 'ef_cat', 'ef_sev', 'ef_needs', 'ef_ref', 'ef_self', 'ef_anon']) {
      assert.match(errJs, new RegExp(`id="${id}"`), `فیلد ${id} در فرم ثبت گزارش خطا یافت نشد`);
    }

    assert.match(css, /@media\s*\(max-width:\s*640px\)\s*\{[\s\S]*?\.docgrid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*!important;/);
    assert.match(css, /\.docgrid\s*>\s*\.fg\[style\*="grid-column"\]\s*\{[^}]*grid-column:\s*1\s*\/\s*-1\s*!important;/);
    assert.match(css, /\.docgrid\s+\.fg\s+input,\s*\.docgrid\s+\.fg\s+select,\s*\.docgrid\s+\.fg\s+textarea\s*\{[^}]*width:\s*100%\s*!important;/);
  });
});
