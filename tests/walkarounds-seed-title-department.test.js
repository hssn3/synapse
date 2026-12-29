'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

// Isolate SQLite on a temporary directory BEFORE loading database-sqlite / seed-range-fill
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-walkaround-seed-'));
process.env.DATA_DIR = tmpDir;
process.env.DB_DIR = path.join(tmpDir, 'database');

const { db } = require('../src/config/database-sqlite');
const {
  WARDS,
  MONTHS,
  WALK_TITLE_BUILDERS,
  buildWalkaroundTitle,
  fillWalkarounds,
} = require('../database/seed-range-fill');

const WARD_ALIASES = [
  ...WARDS.map((w) => [w, w]),
  ['آشپزخانه', 'تغذیه'],
  ['ریکاوری', 'اتاق عمل'],
];

function findMentionedWards(title) {
  const text = String(title || '');
  const found = new Set();
  for (const [needle, canonical] of WARD_ALIASES) {
    if (text.includes(needle)) found.add(canonical);
  }
  return [...found];
}

function assertWalkaroundTitleMatchesDepartment(title, department) {
  const mentioned = findMentionedWards(title);
  if (mentioned.length === 0) return; // neutral title without a specific ward name
  assert.deepEqual(
    mentioned,
    [department],
    `Walkaround title «${title}» mentions ${JSON.stringify(mentioned)} instead of row department «${department}»`
  );
}

test.after(() => {
  try { db.close(); } catch { /* ignore */ }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('findMentionedWards catches legacy title/department mismatches and allows neutral titles', () => {
  assert.deepEqual(findMentionedWards('راند مدیریتی بخش اورژانس — 1405/3'), ['اورژانس']);
  assert.deepEqual(findMentionedWards('بازدید از اتاق عمل و ریکاوری — 1405/1'), ['اتاق عمل']);
  assert.deepEqual(findMentionedWards('بازدید از واحد تغذیه و آشپزخانه — 1404/11'), ['تغذیه']);
  assert.deepEqual(findMentionedWards('راند ایمنی محیط و تأسیسات — 1405/5'), []);
  assert.deepEqual(findMentionedWards('بازدید مدیریتی ایمنی بیمار — 1404/9'), []);
  assert.throws(() => assertWalkaroundTitleMatchesDepartment('راند مدیریتی بخش اورژانس — 1405/3', 'رادیولوژی'));
});

test('buildWalkaroundTitle always aligns with row department across all templates and wards', () => {
  const sampleMonth = { jy: 1405, jm: 3 };
  for (let i = 0; i < WALK_TITLE_BUILDERS.length; i++) {
    for (const ward of WARDS) {
      const title = buildWalkaroundTitle(i, ward, sampleMonth);
      assertWalkaroundTitleMatchesDepartment(title, ward);
      assert.ok(title.endsWith(' — 1405/3'), `Expected Jalali period suffix in «${title}»`);
    }
  }
});

test('fillWalkarounds seeds aligned title/department rows into an isolated DB and is idempotent', () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS management_walkarounds (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL,
      title TEXT NOT NULL,
      visit_date TEXT,
      department TEXT,
      attendees TEXT,
      summary TEXT,
      status TEXT,
      conducted_by TEXT,
      created_by TEXT,
      created_at TEXT
    );
  `);

  const HID = 'test-hospital-walkaround-1';
  const BY = 'test-user-admin-1';
  const expectedCount = MONTHS.filter((_, i) => i % 2 === 0).length;

  const insertedFirst = fillWalkarounds(HID, BY);
  assert.equal(insertedFirst, expectedCount);

  const rows = db
    .prepare('SELECT title, department, visit_date, summary FROM management_walkarounds WHERE hospital_id = ?')
    .all(HID);
  assert.equal(rows.length, expectedCount);

  let departmentSpecificCount = 0;
  for (const row of rows) {
    assert.ok(WARDS.includes(row.department), `Unexpected ward «${row.department}»`);
    assertWalkaroundTitleMatchesDepartment(row.title, row.department);
    if (findMentionedWards(row.title).length > 0) departmentSpecificCount++;
  }
  assert.ok(departmentSpecificCount >= 6, `Expected at least 6 department-specific titles, got ${departmentSpecificCount}`);

  const insertedSecond = fillWalkarounds(HID, BY);
  assert.equal(insertedSecond, 0, 'Second fillWalkarounds run must be idempotent');
  const totalAfter = db
    .prepare('SELECT COUNT(*) AS c FROM management_walkarounds WHERE hospital_id = ?')
    .get(HID).c;
  assert.equal(totalAfter, expectedCount);
});

test('seed-range-fill.js no longer hardcodes independent ward titles in WALK_TITLES', () => {
  const src = fs.readFileSync(path.join(__dirname, '../database/seed-range-fill.js'), 'utf8');
  assert.ok(!src.includes("'راند مدیریتی بخش اورژانس'"), 'Hardcoded اورژانس title must be removed');
  assert.ok(!src.includes("'بازدید از واحد تغذیه و آشپزخانه'"), 'Hardcoded تغذیه title must be removed');
  assert.ok(!src.includes("'بازدید از اتاق عمل و ریکاوری'"), 'Hardcoded اتاق عمل title must be removed');
});

test('renderWalkarounds prefixes non-empty department with «بخش: » in title cell and omits label when empty', async () => {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  let nextRowId = 1;
  const sampleWalkarounds = [
    {
      id: 'wa-1',
      title: 'بازدید مدیریتی ایمنی بیمار — 1405/3',
      department: 'اورژانس',
      visit_date: '2026-06-01',
      status: 'done',
      resolution_count: 2,
      resolution_done_count: 1,
    },
    {
      id: 'wa-2',
      title: 'راند ایمنی محیط و تأسیسات — 1405/5',
      department: '  تأسیسات  ',
      visit_date: '2026-08-01',
      status: 'planned',
      resolution_count: 0,
      resolution_done_count: 0,
    },
    {
      id: 'wa-3',
      title: 'بازدید عمومی بدون بخش — 1405/6',
      department: '',
      visit_date: '2026-09-01',
      status: 'done',
      resolution_count: 0,
      resolution_done_count: 0,
    },
    {
      id: 'wa-4',
      title: 'بازدید با بخش فاصله‌دار — 1405/7',
      department: '   ',
      visit_date: '2026-10-01',
      status: 'closed',
      resolution_count: 0,
      resolution_done_count: 0,
    },
    {
      id: 'wa-5',
      title: 'بازدید با بخش تهی — 1405/8',
      department: null,
      visit_date: '2026-11-01',
      status: 'planned',
      resolution_count: 0,
      resolution_done_count: 0,
    },
  ];
  const snapshotBefore = JSON.parse(JSON.stringify(sampleWalkarounds));

  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    document: { querySelectorAll: () => [] },
    S: { user: { permissions: ['view_walkarounds'] } },
    API: {
      walkarounds: async () => ({ walkarounds: sampleWalkarounds }),
      walkaroundSummary: async () => null,
    },
    esc: (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;'),
    fa: (n) => String(n),
    ic: () => '',
    help: () => '',
    drowNext: () => nextRowId++,
    exBdg: () => '',
    faDateISO: (d) => String(d || '—'),
    drowBtn: () => '',
    drowRow: () => '',
    exBanner: () => '',
    dp: () => '',
    toast: () => {},
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(
    path.join(__dirname, '../public/js/views/quality/walkarounds-library.js'),
    'utf8'
  );
  vm.runInContext(src, ctx, { filename: 'walkarounds-library.js' });

  await ctx.renderWalkarounds();

  const html = dom.content.innerHTML;
  const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
  assert.ok(tbodyMatch, 'Rendered #walkarounds HTML must include <tbody>');

  const titleCells = [];
  const trRe = /<tr>([\s\S]*?)<\/tr>/g;
  let tr;
  while ((tr = trRe.exec(tbodyMatch[1])) !== null) {
    const firstTd = tr[1].match(/<td\b[^>]*>([\s\S]*?)<\/td>/);
    if (firstTd) titleCells.push(firstTd[1].trim());
  }

  assert.equal(titleCells.length, sampleWalkarounds.length);

  // Non-empty departments show «بخش: <department>» inside the title cell
  assert.ok(titleCells[0].includes('بازدید مدیریتی ایمنی بیمار — 1405/3'));
  assert.ok(titleCells[0].includes('<span class="tsub">بخش: اورژانس</span>'));

  assert.ok(titleCells[1].includes('راند ایمنی محیط و تأسیسات — 1405/5'));
  assert.ok(titleCells[1].includes('<span class="tsub">بخش: تأسیسات</span>'));

  // Empty / whitespace / null departments must NOT render the «بخش: » label
  for (const idx of [2, 3, 4]) {
    assert.ok(
      !titleCells[idx].includes('بخش: '),
      `Row ${idx + 1} with empty department must not show «بخش: » label, got: ${titleCells[idx]}`
    );
    assert.ok(
      titleCells[idx].includes('<span class="tsub">بخش ثبت‌نشده</span>'),
      `Row ${idx + 1} should preserve fallback text, got: ${titleCells[idx]}`
    );
  }

  // Display-only guarantee: stored walkaround objects must remain untouched
  assert.deepEqual(sampleWalkarounds, snapshotBefore);
});
