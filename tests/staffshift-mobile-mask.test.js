'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const SHIFT_SCHEDULE_PATH = path.join(ROOT, 'public/js/shift-schedule.js');

function createSandbox(apiOverrides = {}) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  const win = {};
  const sandbox = {
    window: win,
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    document: {
      getElementById: (id) => dom[id] || null,
      querySelectorAll: () => [],
    },
    S: {
      user: {
        permissions: ['view_nursing_hierarchy', 'manage_nursing_hierarchy'],
      },
    },
    ic: () => '',
    fa: (n) => String(n),
    todayJalali: () => ({ jy: 1405, jm: 10, jd: 8 }),
    toGregorian: () => ({ gy: 2026, gm: 12, gd: 29 }),
    toast: () => {},
    API: Object.assign({
      hnMyWards: async () => ({ wards: [] }),
      nursingHierarchy: async () => ({ wards: [{ id: 'w1', title: 'اورژانس' }] }),
      shiftUnits: async () => ({ can_manage: false, units: [] }),
      shiftStaffList: async () => ({ staff: [], can_edit: false }),
      shiftSchedule: async () => ({
        schedule: { ward: 'اورژانس', days: 30, holidays: [], custom_rows: [] },
        staff: [],
        headcount: {},
        settings: { hour_m: 6, clock_m: '07-13', hour_e: 6, clock_e: '13-19', hour_n: 12, clock_n: '19-07', hour_h: 6 },
      }),
    }, apiOverrides),
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(SHIFT_SCHEDULE_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'shift-schedule.js' });
  return { ctx, win, dom };
}

function parseTableRows(html) {
  const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
  assert.ok(tbodyMatch, 'Rendered #staffshift HTML must include <tbody>');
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

test('ssMaskMobile masks mobile numbers to 4 prefix + *** + 2 suffix and handles edge cases', () => {
  const { win } = createSandbox();

  assert.equal(typeof win.ssMaskMobile, 'function');
  assert.equal(win.ssMaskMobile('09120001122'), '0912***22');
  assert.equal(win.ssMaskMobile('0935-000-4488'), '0935***88');
  assert.equal(win.ssMaskMobile('۰۹۱۲۰۰۰۱۱۲۲'), '0912***22');
  assert.equal(win.ssMaskMobile('٠٩١٢٠٠٠١١٢٢'), '0912***22');
  assert.equal(win.ssMaskMobile('+989120001122'), '9891***22');
  assert.equal(win.ssMaskMobile('123456'), '12***6');
  assert.equal(win.ssMaskMobile('123'), '***');
  assert.equal(win.ssMaskMobile(''), '—');
  assert.equal(win.ssMaskMobile('   '), '—');
  assert.equal(win.ssMaskMobile('—'), '—');
  assert.equal(win.ssMaskMobile('-'), '—');
  assert.equal(win.ssMaskMobile(null), '—');
  assert.equal(win.ssMaskMobile(undefined), '—');
});

test('renderShiftSchedule masks mobile column in #staffshift table without exposing full numbers or mutating data', async () => {
  const sampleStaff = Array.from({ length: 25 }, (_, i) => {
    const seq = String(i + 1).padStart(2, '0');
    return {
      id: `st_${i + 1}`,
      first_name: `نمونه${i + 1}`,
      last_name: `آزمایشی${i + 1}`,
      gender: i % 2 === 0 ? 'زن' : 'مرد',
      personnel_code: `P-10${seq}`,
      mobile: i === 24 ? '' : `091200011${seq}`,
      position: 'پرستار',
      years_experience: (i % 10) + 1,
      monthly_hour_quota: 169,
    };
  });

  const snapshotBefore = JSON.parse(JSON.stringify(sampleStaff));
  const { win, dom } = createSandbox({
    shiftStaffList: async () => ({ staff: sampleStaff, can_edit: true }),
  });

  await win.renderShiftSchedule();

  const html = dom.content.innerHTML;
  const rows = parseTableRows(html);
  assert.equal(rows.length, 25, 'All 25 staff rows must be rendered');

  for (let i = 0; i < sampleStaff.length; i++) {
    const s = sampleStaff[i];
    const row = rows[i];
    assert.equal(row[0], `${s.first_name} ${s.last_name}`);
    assert.equal(row[1], s.gender);
    assert.equal(row[2], s.personnel_code);
    assert.equal(row[4], s.position);

    if (s.mobile) {
      const expectedMasked = `${s.mobile.slice(0, 4)}***${s.mobile.slice(-2)}`;
      assert.equal(row[3], expectedMasked, `Row ${i + 1} mobile cell must be masked`);
      assert.ok(
        !html.includes(s.mobile),
        `Full mobile number for row ${i + 1} must NOT appear anywhere in rendered #staffshift table HTML`
      );
    } else {
      assert.equal(row[3], '—');
    }
  }

  // Ensure no unmasked 11-digit Iranian mobile pattern (09xxxxxxxxx) appears in the rendered table HTML
  assert.equal(/09\d{9}/.test(html), false, 'Rendered #staffshift table HTML must not contain any unmasked 09xxxxxxxxx number');

  // Display-only guarantee: original staff records remain untouched
  assert.deepEqual(sampleStaff, snapshotBefore);
});
