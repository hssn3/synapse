'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const VIEW_PATH = path.join(ROOT, 'public/js/views/quality/fmea-errors.js');

function createSandbox() {
  let drowCounter = 0;
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };

  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    window: {},
    document: { querySelectorAll: () => [] },
    S: {
      year: '1405',
      sections: [],
      user: { permissions: ['manage_medical_error_reports', 'submit_medical_error_report'] },
    },
    fa: (n) => String(n),
    esc: (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;'),
    ic: () => '',
    help: () => '',
    drowNext: () => ++drowCounter,
    drowBtn: (id) => `<button type="button" data-drow="${id}">جزئیات</button>`,
    drowRow: () => '',
    dp: () => '',
    faDateISO: (s) => s || '',
    fixText: (s) => s || '',
    exBdg: () => '',
    exBanner: () => '',
    docTabs: () => '',
    jalaliDateInputHtml: () => '',
    applyFieldGuides: () => {},
    toast: () => {},
    API: {},
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(VIEW_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'fmea-errors.js' });
  return { ctx, dom };
}

function parseTableRows(html) {
  const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
  assert.ok(tbodyMatch, 'Rendered #errors HTML must include <tbody>');
  const rows = [];
  const trRe = /<tr>([\s\S]*?)<\/tr>/g;
  let tr;
  while ((tr = trRe.exec(tbodyMatch[1])) !== null) {
    const cells = [];
    const tdRe = /<td\b[^>]*>([\s\S]*?)<\/td>/g;
    let td;
    while ((td = tdRe.exec(tr[1])) !== null) {
      cells.push(td[1].trim());
    }
    if (cells.length) rows.push(cells);
  }
  return rows;
}

test('formatErrTrackingCode normalizes non-ERR values to «بدون کد پیگیری» and preserves ERR codes', () => {
  const { ctx } = createSandbox();

  assert.equal(ctx.formatErrTrackingCode('اورژانس'), 'بدون کد پیگیری');
  assert.equal(ctx.formatErrTrackingCode('زنان'), 'بدون کد پیگیری');
  assert.equal(ctx.formatErrTrackingCode('ICU'), 'بدون کد پیگیری');
  assert.equal(ctx.formatErrTrackingCode(''), 'بدون کد پیگیری');
  assert.equal(ctx.formatErrTrackingCode(null), 'بدون کد پیگیری');
  assert.equal(ctx.formatErrTrackingCode(undefined), 'بدون کد پیگیری');
  assert.equal(ctx.formatErrTrackingCode('—'), 'بدون کد پیگیری');

  assert.equal(ctx.formatErrTrackingCode('ERR-1405-001'), 'ERR-1405-001');
  assert.equal(ctx.formatErrTrackingCode('ERR-OMID-1405-0039'), 'ERR-OMID-1405-0039');
  assert.equal(ctx.formatErrTrackingCode('  ERR-1405-012  '), 'ERR-1405-012');
});

test('formatErrSeverity maps «کم»/low to «خفیف» and «زیاد»/high to «شدید» while keeping other labels intact', () => {
  const { ctx } = createSandbox();

  assert.equal(ctx.formatErrSeverity('کم'), 'خفیف');
  assert.equal(ctx.formatErrSeverity('low'), 'خفیف');
  assert.equal(ctx.formatErrSeverity('LOW'), 'خفیف');
  assert.equal(ctx.formatErrSeverity('زیاد'), 'شدید');
  assert.equal(ctx.formatErrSeverity('high'), 'شدید');
  assert.equal(ctx.formatErrSeverity('HIGH'), 'شدید');

  assert.equal(ctx.formatErrSeverity('خفیف'), 'خفیف');
  assert.equal(ctx.formatErrSeverity('minor'), 'خفیف');
  assert.equal(ctx.formatErrSeverity('متوسط'), 'متوسط');
  assert.equal(ctx.formatErrSeverity('moderate'), 'متوسط');
  assert.equal(ctx.formatErrSeverity('medium'), 'متوسط');
  assert.equal(ctx.formatErrSeverity('شدید'), 'شدید');
  assert.equal(ctx.formatErrSeverity('severe'), 'شدید');
  assert.equal(ctx.formatErrSeverity('حادثه نگهبان (سنتینل)'), 'حادثه نگهبان (سنتینل)');
  assert.equal(ctx.formatErrSeverity('sentinel'), 'حادثه نگهبان (سنتینل)');
  assert.equal(ctx.formatErrSeverity('—'), '—');
  assert.equal(ctx.formatErrSeverity(''), '—');
  assert.equal(ctx.formatErrSeverity(null), '—');
});

test('drawErrList renders normalized tracking code and severity labels without mutating underlying records', () => {
  const { ctx, dom } = createSandbox();
  const sampleReports = [
    { id: '1', tracking_code: 'اورژانس', description: 'خطای دارویی ۱', error_ward: 'اورژانس', severity: 'کم', evaluation_status: 'در انتظار بررسی' },
    { id: '2', tracking_code: 'زنان', description: 'خطای ثبت ۲', error_ward: 'زنان', severity: 'زیاد', evaluation_status: 'در حال بررسی' },
    { id: '3', tracking_code: 'ICU', description: 'خطای تجهیزات ۳', error_ward: 'ICU', severity: 'low', evaluation_status: 'بسته‌شده' },
    { id: '4', tracking_code: 'ERR-1405-004', description: 'خطای مستندسازی ۴', error_ward: 'داخلی', severity: 'high', evaluation_status: 'در انتظار بررسی' },
    { id: '5', tracking_code: 'ERR-1405-005', description: 'خطای خفیف ۵', error_ward: 'جراحی', severity: 'خفیف', evaluation_status: 'بسته‌شده' },
    { id: '6', tracking_code: 'ERR-1405-006', description: 'خطای متوسط ۶', error_ward: 'اطفال', severity: 'متوسط', evaluation_status: 'در حال بررسی' },
    { id: '7', tracking_code: 'ERR-1405-007', description: 'خطای شدید ۷', error_ward: 'CCU', severity: 'شدید', evaluation_status: 'در انتظار بررسی' },
    { id: '8', tracking_code: 'ERR-1405-008', description: 'رویداد سنتینل ۸', error_ward: 'اتاق عمل', severity: 'sentinel', evaluation_status: 'در حال بررسی' },
    { id: '9', tracking_code: 'ERR-1405-009', description: 'رویداد سنتینل فارسی ۹', error_ward: 'اتاق عمل', severity: 'حادثه نگهبان (سنتینل)', evaluation_status: 'در حال بررسی' },
    { id: '10', tracking_code: 'ERR-1405-010', description: 'بدون شدت ۱۰', error_ward: 'آزمایشگاه', severity: '', evaluation_status: 'در انتظار بررسی' },
    { id: '11', tracking_code: 'ERR-1405-011', description: 'خط تیره شدت ۱۱', error_ward: 'رادیولوژی', severity: '—', evaluation_status: 'بسته‌شده' },
  ];

  const snapshotBefore = JSON.parse(JSON.stringify(sampleReports));
  ctx.__sampleReports = sampleReports;
  vm.runInContext('MER.list = __sampleReports; MER.totalAll = __sampleReports.length; drawErrList();', ctx);

  const rows = parseTableRows(dom.content.innerHTML);
  assert.equal(rows.length, sampleReports.length);

  // Column 0: tracking code
  assert.equal(rows[0][0], 'بدون کد پیگیری');
  assert.equal(rows[1][0], 'بدون کد پیگیری');
  assert.equal(rows[2][0], 'بدون کد پیگیری');
  assert.equal(rows[3][0], 'ERR-1405-004');
  assert.equal(rows[4][0], 'ERR-1405-005');
  assert.equal(rows[7][0], 'ERR-1405-008');

  // Column 2: severity
  assert.equal(rows[0][2], 'خفیف');
  assert.equal(rows[1][2], 'شدید');
  assert.equal(rows[2][2], 'خفیف');
  assert.equal(rows[3][2], 'شدید');
  assert.equal(rows[4][2], 'خفیف');
  assert.equal(rows[5][2], 'متوسط');
  assert.equal(rows[6][2], 'شدید');
  assert.equal(rows[7][2], 'حادثه نگهبان (سنتینل)');
  assert.equal(rows[8][2], 'حادثه نگهبان (سنتینل)');
  assert.equal(rows[9][2], '—');
  assert.equal(rows[10][2], '—');

  // Display-only guarantee: original data array and objects are untouched
  assert.deepEqual(sampleReports, snapshotBefore);
});
