'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');

const ROOT = path.resolve(__dirname, '..');
const SHIFT_SCHEDULE_PATH = path.join(ROOT, 'public/js/shift-schedule.js');

function createSandbox(apiOverrides = {}) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
    ssStaffForm: { innerHTML: '' },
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

test('ssOpenStaffForm renders «شماره موبایل» label with full editable mobile value and saves via isolated temp SQLite DB', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-staffshift-edit-'));
  const dbPath = path.join(tmpDir, 'staffshift-test.sqlite');
  const db = new Database(dbPath);

  try {
    db.exec(`
      CREATE TABLE ward_staff (
        id TEXT PRIMARY KEY,
        hospital_id TEXT NOT NULL,
        ward TEXT NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        gender TEXT NOT NULL,
        personnel_code TEXT,
        mobile TEXT,
        position TEXT,
        hire_date TEXT,
        monthly_hour_quota INTEGER NOT NULL DEFAULT 169,
        years_experience INTEGER,
        extra_info TEXT DEFAULT '{}',
        is_active INTEGER NOT NULL DEFAULT 1
      );
    `);

    const initialMobile = '09123456761';
    const updatedMobile = '09351112289';
    db.prepare(`
      INSERT INTO ward_staff
        (id, hospital_id, ward, first_name, last_name, gender, personnel_code, mobile, position, hire_date, monthly_hour_quota, years_experience, extra_info, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      'st_edit_1',
      'hosp_tmp_1',
      'اورژانس',
      'مریم',
      'آزمایشی',
      'زن',
      'P-2061',
      initialMobile,
      'پرستار',
      '1402-01-15',
      169,
      4,
      JSON.stringify({ national_id: '', education: 'کارشناسی', marital_status: '', address: '', note: '' })
    );

    const readWardStaff = (ward) => db
      .prepare('SELECT * FROM ward_staff WHERE hospital_id = ? AND ward = ? AND is_active = 1')
      .all('hosp_tmp_1', ward)
      .map((r) => ({ ...r, extra_info: JSON.parse(r.extra_info || '{}') }));

    const { win, dom } = createSandbox({
      shiftStaffList: async (ward) => ({ staff: readWardStaff(ward), can_edit: true }),
      shiftStaffUpdate: async (id, body) => {
        db.prepare(`
          UPDATE ward_staff
          SET first_name = ?, last_name = ?, gender = ?, personnel_code = ?, mobile = ?,
              position = ?, hire_date = ?, monthly_hour_quota = ?, years_experience = ?, extra_info = ?
          WHERE id = ? AND hospital_id = ?
        `).run(
          body.first_name,
          body.last_name,
          body.gender,
          body.personnel_code || null,
          body.mobile || null,
          body.position || null,
          body.hire_date || null,
          Number(body.monthly_hour_quota) || 169,
          body.years_experience === null || body.years_experience === '' ? null : Number(body.years_experience),
          JSON.stringify(body.extra_info || {}),
          id,
          'hosp_tmp_1'
        );
        return { status: 'updated' };
      },
    });

    // 1) Initial table view must mask mobile to 0912***61 and not leak full number
    await win.renderShiftSchedule();
    const initialRows = parseTableRows(dom.content.innerHTML);
    assert.equal(initialRows.length, 1);
    assert.equal(initialRows[0][3], '0912***61');
    assert.equal(dom.content.innerHTML.includes(initialMobile), false);

    // 2) Opening edit form must show label «شماره موبایل» and full editable value in #ss_mobile
    win.ssOpenStaffForm('st_edit_1');
    const formHtml = dom.ssStaffForm.innerHTML;
    assert.match(
      formHtml,
      /<label>شماره موبایل<\/label>\s*<input\b[^>]*id="ss_mobile"[^>]*>/,
      'Edit form must contain «شماره موبایل» label paired with #ss_mobile input'
    );
    const mobileInputMatch = formHtml.match(/<input\b[^>]*id="ss_mobile"[^>]*>/);
    assert.ok(mobileInputMatch, 'Edit form must render <input id="ss_mobile">');
    const mobileInputTag = mobileInputMatch[0];
    assert.match(mobileInputTag, new RegExp(`value="${initialMobile}"`), 'Edit form #ss_mobile must prefill full unmasked mobile number');
    assert.equal(mobileInputTag.includes('0912***61'), false, 'Edit form #ss_mobile must NOT prefill masked mobile');
    assert.doesNotMatch(mobileInputTag, /\b(readonly|disabled)\b/i, 'Edit form #ss_mobile must be editable (not readonly/disabled)');

    // 3) Saving edited mobile updates temp SQLite DB and re-renders masked value in table while keeping full value in edit form
    dom.ss_fn = { value: 'مریم' };
    dom.ss_ln = { value: 'آزمایشی' };
    dom.ss_gender = { value: 'زن' };
    dom.ss_code = { value: 'P-2061' };
    dom.ss_mobile = { value: updatedMobile };
    dom.ss_position = { value: 'پرستار' };
    dom.ss_hire = { value: '1402-01-15' };
    dom.ss_quota = { value: '169' };
    dom.ss_exp = { value: '4' };
    dom.ss_x_nid = { value: '' };
    dom.ss_x_edu = { value: 'کارشناسی' };
    dom.ss_x_marital = { value: '' };
    dom.ss_x_address = { value: '' };
    dom.ss_x_note = { value: '' };

    await win.ssSaveStaff('st_edit_1');

    const storedRow = db.prepare('SELECT mobile FROM ward_staff WHERE id = ?').get('st_edit_1');
    assert.equal(storedRow.mobile, updatedMobile, 'Temp SQLite DB must persist full edited mobile number');

    const updatedRows = parseTableRows(dom.content.innerHTML);
    assert.equal(updatedRows[0][3], '0935***89', 'Table must display newly masked mobile after save');
    assert.equal(dom.content.innerHTML.includes(updatedMobile), false, 'Full updated mobile must not appear in table HTML');

    win.ssOpenStaffForm('st_edit_1');
    const reopenedMatch = dom.ssStaffForm.innerHTML.match(/<input\b[^>]*id="ss_mobile"[^>]*>/);
    assert.ok(reopenedMatch);
    assert.match(reopenedMatch[0], new RegExp(`value="${updatedMobile}"`), 'Reopened edit form must show updated full mobile');
  } finally {
    try { db.close(); } catch { /* ignore */ }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

