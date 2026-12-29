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

test('renderShiftSchedule covers counting and rendering for all 13 #staffshift wards/units with masked mobiles on isolated temp SQLite DB', async () => {
  const CLINICAL_WARDS = [
    { id: 'w_01', title: 'اورژانس', count: 4 },
    { id: 'w_02', title: 'مراقبت‌های ویژه (ICU)', count: 4 },
    { id: 'w_03', title: 'قلب (CCU)', count: 3 },
    { id: 'w_04', title: 'جراحی عمومی', count: 3 },
    { id: 'w_05', title: 'داخلی', count: 3 },
    { id: 'w_06', title: 'اطفال', count: 3 },
    { id: 'w_07', title: 'زنان و زایمان', count: 3 },
    { id: 'w_08', title: 'ارتوپدی', count: 3 },
    { id: 'w_09', title: 'اتاق عمل', count: 3 },
    { id: 'w_10', title: 'ریکاوری (بعد از عمل)', count: 2 },
    { id: 'w_11', title: 'دیالیز', count: 3 },
    { id: 'w_12', title: 'مراقبت‌های ویژه نوزادان (NICU)', count: 3 },
  ];
  const NURSING_OFFICE = { id: 'u_13', title: 'دفتر پرستاری', kind: 'ستادی', count: 4 };
  const ALL_13_WARDS = [...CLINICAL_WARDS.map((w) => w.title), NURSING_OFFICE.title];

  // Verify the 13 canonical wards/units stay aligned with database/seed-shift-sample.js
  const seedShiftSrc = fs.readFileSync(path.join(ROOT, 'database/seed-shift-sample.js'), 'utf8');
  for (const w of ALL_13_WARDS) {
    assert.ok(
      seedShiftSrc.includes(`'${w}'`),
      `Canonical ward/unit «${w}» must exist in database/seed-shift-sample.js`
    );
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-staffshift-all13-'));
  const dbPath = path.join(tmpDir, 'staffshift-all13-test.sqlite');
  const db = new Database(dbPath);

  const SHIFT_SETTINGS = {
    hour_m: 6,
    clock_m: '07:00-13:30',
    hour_e: 6,
    clock_e: '13:00-19:00',
    hour_n: 12,
    clock_n: '19:00-07:00',
    hour_h: 6,
  };
  const cellHours = (code) => {
    if (!code) return 0;
    if (code.includes('H')) return SHIFT_SETTINGS.hour_h;
    let h = 0;
    if (code.includes('M')) h += SHIFT_SETTINGS.hour_m;
    if (code.includes('E')) h += SHIFT_SETTINGS.hour_e;
    if (code.includes('N')) h += SHIFT_SETTINGS.hour_n;
    return h;
  };

  try {
    db.exec(`
      CREATE TABLE nursing_wards (
        id TEXT PRIMARY KEY,
        hospital_id TEXT NOT NULL,
        title TEXT NOT NULL
      );
      CREATE TABLE shift_units (
        id TEXT PRIMARY KEY,
        hospital_id TEXT NOT NULL,
        title TEXT NOT NULL,
        kind TEXT,
        sort_order INTEGER DEFAULT 0
      );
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
      CREATE TABLE shift_schedules (
        id TEXT PRIMARY KEY,
        hospital_id TEXT NOT NULL,
        ward TEXT NOT NULL,
        jalali_year INTEGER NOT NULL,
        jalali_month INTEGER NOT NULL,
        note TEXT,
        holidays TEXT DEFAULT '',
        description TEXT,
        custom_rows TEXT DEFAULT '[]'
      );
      CREATE TABLE shift_entries (
        id TEXT PRIMARY KEY,
        schedule_id TEXT NOT NULL,
        staff_id TEXT NOT NULL,
        day INTEGER NOT NULL,
        codes TEXT NOT NULL
      );
    `);

    const HID = 'test_center_01';
    const YEAR = 1405;
    const MONTH = 10;
    const DAYS = 30;
    const CLINICAL_ROLES = ['سرپرستار', 'پرستار', 'کمک‌پرستار', 'منشی بخش'];
    const OFFICE_ROLES = ['مدیر پرستاری', 'سوپروایزر بالینی', 'سوپروایزر کنترل عفونت', 'منشی دفتر پرستاری'];
    const SHIFT_CODES = ['M', 'E', 'N', 'H'];

    const insWard = db.prepare('INSERT INTO nursing_wards (id, hospital_id, title) VALUES (?, ?, ?)');
    const insUnit = db.prepare('INSERT INTO shift_units (id, hospital_id, title, kind, sort_order) VALUES (?, ?, ?, ?, 0)');
    const insStaff = db.prepare(`
      INSERT INTO ward_staff
        (id, hospital_id, ward, first_name, last_name, gender, personnel_code, mobile, position, hire_date, monthly_hour_quota, years_experience, extra_info, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', 1)
    `);
    const insSched = db.prepare(`
      INSERT INTO shift_schedules (id, hospital_id, ward, jalali_year, jalali_month, note, holidays, description, custom_rows)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]')
    `);
    const insEntry = db.prepare(`
      INSERT INTO shift_entries (id, schedule_id, staff_id, day, codes)
      VALUES (?, ?, ?, ?, ?)
    `);

    for (const w of CLINICAL_WARDS) insWard.run(w.id, HID, w.title);
    insUnit.run(NURSING_OFFICE.id, HID, NURSING_OFFICE.title, NURSING_OFFICE.kind);

    let seq = 1;
    const expectedByWard = new Map();
    for (const item of [...CLINICAL_WARDS, NURSING_OFFICE]) {
      const roles = item.title === NURSING_OFFICE.title ? OFFICE_ROLES : CLINICAL_ROLES;
      const schedId = `sched_${item.id}`;
      insSched.run(schedId, HID, item.title, YEAR, MONTH, '۲۶ روز کاری تست', '5,12,19,26', 'برنامه شیفت تست');

      const day1Expected = { M: 0, E: 0, N: 0, H: 0 };
      for (let i = 0; i < item.count; i++) {
        const staffId = `st_${item.id}_${i + 1}`;
        const role = roles[i % roles.length];
        const mobile = `0912${String(1000000 + seq * 137).slice(0, 7)}`;
        insStaff.run(
          staffId,
          HID,
          item.title,
          'تست',
          `${role} ${i + 1}`,
          i % 2 === 0 ? 'زن' : 'مرد',
          `T-${1000 + seq}`,
          mobile,
          role,
          '1402-01-01',
          169,
          (i % 10) + 2
        );
        const day1Code = SHIFT_CODES[i % SHIFT_CODES.length];
        day1Expected[day1Code]++;
        insEntry.run(`ent_${staffId}_1`, schedId, staffId, 1, day1Code);
        insEntry.run(`ent_${staffId}_2`, schedId, staffId, 2, SHIFT_CODES[(i + 1) % SHIFT_CODES.length]);
        seq++;
      }
      expectedByWard.set(item.title, { count: item.count, day1Expected });
    }

    const { win, dom } = createSandbox({
      nursingHierarchy: async () => ({
        wards: db.prepare('SELECT id, title FROM nursing_wards WHERE hospital_id = ?').all(HID),
      }),
      shiftUnits: async () => ({
        can_manage: true,
        units: db.prepare('SELECT id, title, kind FROM shift_units WHERE hospital_id = ? ORDER BY sort_order').all(HID),
      }),
      shiftStaffList: async (ward) => ({
        ward,
        staff: db
          .prepare('SELECT * FROM ward_staff WHERE hospital_id = ? AND ward = ? AND is_active = 1 ORDER BY personnel_code')
          .all(HID, ward),
        can_edit: true,
      }),
      shiftSchedule: async (ward, year, month) => {
        const sched = db
          .prepare('SELECT * FROM shift_schedules WHERE hospital_id = ? AND ward = ? AND jalali_year = ? AND jalali_month = ?')
          .get(HID, ward, year, month);
        const staffRows = db
          .prepare('SELECT * FROM ward_staff WHERE hospital_id = ? AND ward = ? AND is_active = 1 ORDER BY personnel_code')
          .all(HID, ward);
        const entries = sched
          ? db.prepare('SELECT staff_id, day, codes FROM shift_entries WHERE schedule_id = ?').all(sched.id)
          : [];
        const byStaff = {};
        for (const e of entries) {
          (byStaff[e.staff_id] = byStaff[e.staff_id] || {})[e.day] = e.codes;
        }
        const headcount = {};
        for (let d = 1; d <= DAYS; d++) headcount[d] = { M: 0, E: 0, N: 0, H: 0 };
        const gridStaff = staffRows.map((s) => {
          const cells = byStaff[s.id] || {};
          let total = 0;
          for (let d = 1; d <= DAYS; d++) {
            const c = cells[d] || '';
            total += cellHours(c);
            if (c.includes('M')) headcount[d].M++;
            if (c.includes('E')) headcount[d].E++;
            if (c.includes('N')) headcount[d].N++;
            if (c.includes('H')) headcount[d].H++;
          }
          return {
            id: s.id,
            first_name: s.first_name,
            last_name: s.last_name,
            personnel_code: s.personnel_code,
            position: s.position,
            gender: s.gender,
            monthly_hour_quota: s.monthly_hour_quota,
            years_experience: s.years_experience,
            cells,
            total_hours: total,
            overtime: total - s.monthly_hour_quota,
          };
        });
        return {
          schedule: {
            ward,
            jalali_year: year,
            jalali_month: month,
            note: sched ? sched.note : null,
            days: DAYS,
            holidays: sched && sched.holidays ? sched.holidays.split(',').map((n) => parseInt(n, 10)) : [],
            description: sched ? sched.description : null,
            custom_rows: [],
          },
          settings: SHIFT_SETTINGS,
          staff: gridStaff,
          headcount,
          can_edit: true,
        };
      },
    });

    await win.renderShiftSchedule();

    // 1) All 13 ward/unit buttons must be rendered
    const initialHtml = dom.content.innerHTML;
    const wardButtonMatches = [...initialHtml.matchAll(/onclick="ssSelectWardByIndex\((\d+)\)">([^<]+)<\/button>/g)];
    assert.equal(wardButtonMatches.length, 13, 'All 13 #staffshift wards/units must render as selectable buttons');
    assert.deepEqual(
      wardButtonMatches.map((m) => m[2]),
      ALL_13_WARDS,
      'Rendered #staffshift ward buttons must match all 13 canonical wards/units'
    );

    // 2) Iterate over every single one of the 13 wards/units: verify count, staff table, mobile mask, and shift grid
    const visitedWards = [];
    for (let i = 0; i < ALL_13_WARDS.length; i++) {
      const wardTitle = ALL_13_WARDS[i];
      const expected = expectedByWard.get(wardTitle);
      const dbCount = db
        .prepare('SELECT COUNT(*) AS c FROM ward_staff WHERE hospital_id = ? AND ward = ? AND is_active = 1')
        .get(HID, wardTitle).c;
      assert.equal(dbCount, expected.count, `Temp DB count mismatch for «${wardTitle}»`);

      await win.ssSelectWardByIndex(i);
      win.ssSelectTab('staff');

      const staffHtml = dom.content.innerHTML;
      assert.ok(
        staffHtml.includes(`پرسنل بخش «${wardTitle}»`),
        `Staff tab header must display «${wardTitle}»`
      );
      const staffRows = parseTableRows(staffHtml);
      assert.equal(
        staffRows.length,
        dbCount,
        `Rendered staff table row count for «${wardTitle}» must equal DB count (${dbCount})`
      );
      for (const row of staffRows) {
        assert.match(row[3], /^\d{4}\*\*\*\d{2}$/, `Mobile cell in «${wardTitle}» must be masked, got: ${row[3]}`);
      }
      assert.equal(
        /09\d{9}/.test(staffHtml),
        false,
        `Staff tab HTML for «${wardTitle}» must not leak any unmasked 09xxxxxxxxx number`
      );

      // Switch to shift schedule grid tab and verify rendering + headcount rows
      win.ssSelectTab('grid');
      const gridHtml = dom.content.innerHTML;
      assert.ok(
        gridHtml.includes(`بخش «${wardTitle}»`),
        `Grid tab header must display «${wardTitle}»`
      );
      assert.ok(gridHtml.includes('<table class="ss-grid">'), `Shift schedule grid must render for «${wardTitle}»`);
      const gridRows = parseTableRows(gridHtml);
      assert.equal(
        gridRows.length,
        dbCount,
        `Rendered shift grid staff row count for «${wardTitle}» must equal DB count (${dbCount})`
      );

      for (const code of ['M', 'E', 'N', 'H']) {
        const hcMatch = gridHtml.match(new RegExp(`<tr class="ss-hc-row ss-hc-${code}">([\\s\\S]*?)<\\/tr>`));
        assert.ok(hcMatch, `Headcount row ss-hc-${code} must render for «${wardTitle}»`);
        const tdVals = [...hcMatch[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].trim());
        assert.equal(
          Number(tdVals[1]),
          expected.day1Expected[code],
          `Day 1 headcount for shift ${code} in «${wardTitle}» must match DB entries`
        );
      }
      assert.equal(
        /09\d{9}/.test(gridHtml),
        false,
        `Grid tab HTML for «${wardTitle}» must not leak any unmasked 09xxxxxxxxx number`
      );

      visitedWards.push(wardTitle);
    }

    assert.equal(visitedWards.length, 13, 'All 13 wards/units must be verified');
    assert.deepEqual(visitedWards, ALL_13_WARDS);
  } finally {
    try { db.close(); } catch { /* ignore */ }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

