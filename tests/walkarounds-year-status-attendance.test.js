'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

// Isolate SQLite on a temporary directory BEFORE requiring database/route modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-walkarounds-consistency-'));
process.env.DATA_DIR = tmpDir;
process.env.DB_DIR = path.join(tmpDir, 'database');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'synapse-test-jwt-secret-walkarounds';

const { db } = require('../src/config/database-sqlite');
const walkaroundsRouter = require('../src/modules/quality/walkarounds.routes');
const { tehranTodayStr } = require('../src/config/jalali');

const ROOT = path.resolve(__dirname, '..');
const WA_VIEW_PATH = path.join(ROOT, 'public/js/views/quality/walkarounds-library.js');
const API_JS_PATH = path.join(ROOT, 'public/js/api.js');

function getRouteHandler(router, routePath, method = 'get') {
  const layer = router.stack.find(
    (l) => l.route && l.route.path === routePath && l.route.methods[method]
  );
  assert.ok(layer, `Route ${method.toUpperCase()} ${routePath} must exist`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

function invokeHandler(handler, req) {
  let statusCode = 200;
  let body = null;
  const res = {
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; return this; },
  };
  handler(req, res);
  return { statusCode, body };
}

test.after(() => {
  try { db.close(); } catch { /* ignore */ }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('backend /walkarounds and /walkarounds/summary honor active Jalali year, explicit scope, past_due filter, and 1-decimal attendance pct', () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      hospital_id TEXT,
      full_name TEXT
    );
    CREATE TABLE IF NOT EXISTS management_walkarounds (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL,
      title TEXT NOT NULL,
      visit_date TEXT,
      department TEXT,
      attendees TEXT,
      absentees TEXT,
      summary TEXT,
      status TEXT,
      conducted_by TEXT,
      created_by TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS walkaround_resolutions (
      id TEXT PRIMARY KEY,
      walkaround_id TEXT NOT NULL,
      hospital_id TEXT NOT NULL,
      description TEXT NOT NULL,
      responsible_user_id TEXT,
      responsible_name TEXT,
      department TEXT,
      status TEXT,
      due_date TEXT,
      completed_at TEXT,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  const HID = 'hosp-wa-test-1';
  const UID = 'user-wa-test-1';
  db.prepare('INSERT INTO users (id, hospital_id, full_name) VALUES (?, ?, ?)').run(UID, HID, 'دکتر نمونه');

  const insWalk = db.prepare(`
    INSERT INTO management_walkarounds
      (id, hospital_id, title, visit_date, department, attendees, absentees, summary, status, conducted_by, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insRes = db.prepare(`
    INSERT INTO walkaround_resolutions
      (id, walkaround_id, hospital_id, description, responsible_user_id, responsible_name, department, status, due_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const fourAtt = 'ریاست، مدیر بهبود کیفیت، مترون، مسئول ایمنی بیمار';
  const oneAbs = 'نماینده تدارکات';

  // Mirror real production totals:
  // 1405 (2026-03-21 .. 2027-03-20): 6 completed (24 present, 3 absent) + 5 past-due planned (0/0) + 1 future planned (0/0) = 12 in 1405
  // 1404 (2025-03-21 .. 2026-03-20): 6 closed (24 present, 0 absent)
  // 1403 (2024-03-20 .. 2025-03-20): 1 closed (4 present, 0 absent)
  // All-years attendance: 52 present, 3 absent => 52 / 55 = 94.5454... => 94.5%
  const rows = [
    // 1405 past-due planned (5 rows)
    ['w-1405-p1', 'بازدید موعدگذشته ۱', '2026-12-13', 'اورژانس', '[]', '[]', 'planned'],
    ['w-1405-p2', 'بازدید موعدگذشته ۲', '2026-12-13', 'داخلی', '[]', '[]', 'planned'],
    ['w-1405-p3', 'بازدید موعدگذشته ۳', '2026-12-13', 'جراحی', '[]', '[]', 'planned'],
    ['w-1405-p4', 'بازدید موعدگذشته ۴', '2026-12-13', 'ICU', '[]', '[]', 'planned'],
    ['w-1405-p5', 'بازدید موعدگذشته ۵', '2026-12-13', 'تغذیه', '[]', '[]', 'planned'],
    // 1405 future planned (1 row)
    ['w-1405-fut', 'بازدید برنامه‌ریزی‌شده آینده', '2027-02-10', 'رادیولوژی', '[]', '[]', 'planned'],
    // 1405 completed (6 rows => 24 present, 3 absent => 24/27 = 88.9%)
    ['w-1405-c1', 'بازدید ۱۴۰۵ — ۱', '2026-08-11', 'ICU', fourAtt, null, 'closed'],
    ['w-1405-c2', 'بازدید ۱۴۰۵ — ۲', '2026-06-10', 'رادیولوژی', fourAtt, null, 'closed'],
    ['w-1405-c3', 'بازدید ۱۴۰۵ — ۳', '2026-05-30', 'تغذیه', fourAtt, oneAbs, 'done'],
    ['w-1405-c4', 'بازدید ۱۴۰۵ — ۴', '2026-05-01', 'CCU', fourAtt, oneAbs, 'closed'],
    ['w-1405-c5', 'بازدید ۱۴۰۵ — ۵', '2026-04-09', 'دیالیز', fourAtt, null, 'closed'],
    ['w-1405-c6', 'بازدید ۱۴۰۵ — ۶', '2026-04-04', 'اورژانس', fourAtt, oneAbs, 'closed'],
    // 1404 (6 rows => 24 present, 0 absent => 100%)
    ['w-1404-1', 'بازدید ۱۴۰۴ — ۱', '2026-02-09', 'زنان', fourAtt, null, 'closed'],
    ['w-1404-2', 'بازدید ۱۴۰۴ — ۲', '2025-12-11', 'داخلی', fourAtt, null, 'closed'],
    ['w-1404-3', 'بازدید ۱۴۰۴ — ۳', '2025-10-12', 'ICU', fourAtt, null, 'closed'],
    ['w-1404-4', 'بازدید ۱۴۰۴ — ۴', '2025-08-11', 'جراحی', fourAtt, null, 'closed'],
    ['w-1404-5', 'بازدید ۱۴۰۴ — ۵', '2025-06-10', 'CCU', fourAtt, null, 'closed'],
    ['w-1404-6', 'بازدید ۱۴۰۴ — ۶', '2025-04-09', 'داخلی', fourAtt, null, 'closed'],
    // 1403 (1 row => 4 present, 0 absent)
    ['w-1403-1', 'بازدید ۱۴۰۳ — ۱', '2025-02-08', 'تغذیه', fourAtt, null, 'closed'],
  ];

  for (const [id, title, visitDate, dept, att, abs, status] of rows) {
    insWalk.run(id, HID, title, visitDate, dept, att, abs, '', status, UID, UID);
  }
  insRes.run('r-1405-1', 'w-1405-c1', HID, 'مصوبه ۱۴۰۵', UID, 'دکتر نمونه', 'ICU', 'done', '2026-09-01');
  insRes.run('r-1404-1', 'w-1404-1', HID, 'مصوبه ۱۴۰۴', UID, 'دکتر نمونه', 'زنان', 'not_done', '2026-03-01');

  const listHandler = getRouteHandler(walkaroundsRouter, '/walkarounds', 'get');
  const sumHandler = getRouteHandler(walkaroundsRouter, '/walkarounds/summary', 'get');

  // 1) Active year 1405 only — 1404 and 1403 must NOT leak into list or summary
  const list1405 = invokeHandler(listHandler, { hospitalId: HID, query: { year: '1405' } });
  assert.equal(list1405.statusCode, 200);
  assert.equal(list1405.body.scope, 'year');
  assert.equal(list1405.body.year, 1405);
  assert.equal(list1405.body.walkarounds.length, 12);
  assert.ok(list1405.body.walkarounds.every((w) => w.visit_date >= '2026-03-21' && w.visit_date < '2027-03-21'));

  const sum1405 = invokeHandler(sumHandler, { hospitalId: HID, query: { year: '1405' } });
  assert.equal(sum1405.statusCode, 200);
  assert.equal(sum1405.body.scope, 'year');
  assert.equal(sum1405.body.year, 1405);
  assert.equal(sum1405.body.walkaround_count, 12);
  assert.equal(sum1405.body.totals.total, 1, '1405 summary must exclude 1404 resolutions');
  assert.deepEqual(sum1405.body.attendance, { present: 24, absent: 3, total: 27, present_pct: 88.9 });

  // 2) Year 1404 only
  const list1404 = invokeHandler(listHandler, { hospitalId: HID, query: { year: '1404' } });
  assert.equal(list1404.body.walkarounds.length, 6);
  const sum1404 = invokeHandler(sumHandler, { hospitalId: HID, query: { year: '1404' } });
  assert.equal(sum1404.body.walkaround_count, 6);
  assert.deepEqual(sum1404.body.attendance, { present: 24, absent: 0, total: 24, present_pct: 100 });

  // 3) Explicit all years: 52 present + 3 absent = 55 => 94.5% (NOT rounded to 95%)
  const listAll = invokeHandler(listHandler, { hospitalId: HID, query: { year: 'all' } });
  assert.equal(listAll.body.scope, 'all');
  assert.equal(listAll.body.year, null);
  assert.equal(listAll.body.walkarounds.length, 19);

  const sumAll = invokeHandler(sumHandler, { hospitalId: HID, query: { year: 'all' } });
  assert.equal(sumAll.body.scope, 'all');
  assert.equal(sumAll.body.year, null);
  assert.equal(sumAll.body.walkaround_count, 19);
  assert.deepEqual(sumAll.body.attendance, { present: 52, absent: 3, total: 55, present_pct: 94.5 });

  // 4) Status filters: past_due vs planned
  const today = tehranTodayStr();
  if (today > '2026-12-13' && today < '2027-02-10') {
    const pastDue = invokeHandler(listHandler, { hospitalId: HID, query: { year: '1405', status: 'past_due' } });
    assert.equal(pastDue.body.walkarounds.length, 5);
    const futurePlanned = invokeHandler(listHandler, { hospitalId: HID, query: { year: '1405', status: 'planned' } });
    assert.equal(futurePlanned.body.walkarounds.length, 1);
    assert.equal(futurePlanned.body.walkarounds[0].id, 'w-1405-fut');
  }

  // 5) Stored status values must remain untouched in DB (display-only past-due status)
  const storedStatuses = db
    .prepare("SELECT status FROM management_walkarounds WHERE id LIKE 'w-1405-p%'")
    .all()
    .map((r) => r.status);
  assert.deepEqual(storedStatuses, ['planned', 'planned', 'planned', 'planned', 'planned']);
});

test('frontend walkarounds view enforces active Jalali year scope, honest past-due status badge, and 1-decimal attendance pct (52/55 = ۹۴٫۵٪)', async () => {
  const FA = '۰۱۲۳۴۵۶۷۸۹';
  const faDigits = (n) => String(n).replace(/[0-9]/g, (d) => FA[+d]);

  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  let nextRowId = 1;
  const calls = { list: [], summary: [] };

  const mixedWalkarounds = [
    {
      id: 'wa-past-1',
      title: 'بازدید موعدگذشته ۱۴۰۵',
      department: 'اورژانس',
      visit_date: '2026-12-13',
      status: 'planned',
      resolution_count: 0,
      resolution_done_count: 0,
    },
    {
      id: 'wa-today',
      title: 'بازدید امروز ۱۴۰۵',
      department: 'داخلی',
      visit_date: '2026-12-30',
      status: 'planned',
      resolution_count: 0,
      resolution_done_count: 0,
    },
    {
      id: 'wa-future',
      title: 'بازدید آینده ۱۴۰۵',
      department: 'جراحی',
      visit_date: '2027-01-15',
      status: 'planned',
      resolution_count: 0,
      resolution_done_count: 0,
    },
    {
      id: 'wa-done-1405',
      title: 'بازدید انجام‌شده ۱۴۰۵',
      department: 'ICU',
      visit_date: '2026-08-11',
      status: 'done',
      resolution_count: 2,
      resolution_done_count: 2,
    },
    {
      id: 'wa-closed-1404',
      title: 'بازدید سال قبل ۱۴۰۴',
      department: 'زنان',
      visit_date: '2026-02-09',
      status: 'closed',
      resolution_count: 1,
      resolution_done_count: 1,
    },
    {
      id: 'wa-closed-1403',
      title: 'بازدید سال ۱۴۰۳',
      department: 'تغذیه',
      visit_date: '2025-02-08',
      status: 'closed',
      resolution_count: 1,
      resolution_done_count: 1,
    },
  ];
  const snapshotBefore = JSON.parse(JSON.stringify(mixedWalkarounds));

  let summaryPayload = {
    scope: 'year',
    year: 1405,
    walkaround_count: 4,
    totals: { total: 2, done: 2, in_progress: 0, not_done: 0, overdue: 0, completion_pct: 100 },
    by_department: [],
    by_responsible: [],
    // Deliberately supply stale integer present_pct to prove UI recalculates from present/(present+absent)
    attendance: { present: 24, absent: 3, present_pct: 89 },
  };

  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    document: { querySelectorAll: () => [] },
    S: { year: 1405, user: { permissions: ['view_walkarounds'] } },
    todayISO: () => '2026-12-30',
    todayJalali: () => ({ jy: 1405, jm: 10, jd: 9 }),
    API: {
      walkarounds: async (qs) => {
        calls.list.push(qs);
        return { walkarounds: mixedWalkarounds };
      },
      walkaroundSummary: async (qs) => {
        calls.summary.push(qs);
        return summaryPayload;
      },
    },
    esc: (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;'),
    fa: faDigits,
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
  vm.runInContext(fs.readFileSync(WA_VIEW_PATH, 'utf8'), ctx, { filename: 'walkarounds-library.js' });

  // 1) Active Jalali year (1405): only 4 rows from 1405 appear, 1404 & 1403 excluded
  await ctx.renderWalkarounds();
  assert.equal(calls.list[0], 'year=1405');
  assert.equal(calls.summary[0], 'year=1405');

  const html1405 = dom.content.innerHTML;
  assert.ok(html1405.includes('۴ بازدید (سال ۱۴۰۵)'), 'list header must show 1405 count and explicit year scope');
  assert.ok(html1405.includes('در ۴ بازدید (سال ۱۴۰۵):'), 'attendance footer must label active year scope');
  assert.ok(html1405.includes('۸۸٫۹٪'), '24/27 attendance must render as ۸۸٫۹٪ with 1 decimal place');
  assert.ok(html1405.includes('۲۴ از ۲۷'), 'attendance must display exact numerator and denominator');
  assert.ok(!html1405.includes('بازدید سال قبل ۱۴۰۴'), '1404 walkaround must not appear under active year 1405');
  assert.ok(!html1405.includes('بازدید سال ۱۴۰۳'), '1403 walkaround must not appear under active year 1405');

  // Verify row-level status badges
  const rowFor = (html, title) => {
    const idx = html.indexOf(title);
    assert.notEqual(idx, -1, `Row for "${title}" must exist`);
    const start = html.lastIndexOf('<tr>', idx);
    const end = html.indexOf('</tr>', idx);
    return html.slice(start, end + 5);
  };

  const pastRow = rowFor(html1405, 'بازدید موعدگذشته ۱۴۰۵');
  assert.ok(pastRow.includes('data-wa-status="past_due"'), 'past-due uncompleted visit must be tagged past_due');
  assert.ok(pastRow.includes('موعد گذشته — نیازمند تعیین تکلیف'), 'past-due visit must show honest past-due badge');
  assert.ok(!pastRow.includes('برنامه‌ریزی‌شده'), 'past-due visit must NOT remain labeled برنامه‌ریزی‌شده');

  const todayRow = rowFor(html1405, 'بازدید امروز ۱۴۰۵');
  assert.ok(todayRow.includes('data-wa-status="planned"'));
  assert.ok(todayRow.includes('برنامه‌ریزی‌شده'));

  const futureRow = rowFor(html1405, 'بازدید آینده ۱۴۰۵');
  assert.ok(futureRow.includes('data-wa-status="planned"'));
  assert.ok(futureRow.includes('برنامه‌ریزی‌شده'));

  const doneRow = rowFor(html1405, 'بازدید انجام‌شده ۱۴۰۵');
  assert.ok(doneRow.includes('data-wa-status="done"'));
  assert.ok(doneRow.includes('انجام‌شده'));

  // 2) Explicit "all years" scope: all 6 rows shown, explicitly labeled "همه سال‌ها", 52/55 => ۹۴٫۵٪
  summaryPayload = {
    scope: 'all',
    year: null,
    walkaround_count: 6,
    totals: { total: 4, done: 4, in_progress: 0, not_done: 0, overdue: 0, completion_pct: 100 },
    by_department: [],
    by_responsible: [],
    // Deliberately pass stale integer 95 to ensure UI computes 52/55 = 94.5% directly
    attendance: { present: 52, absent: 3, present_pct: 95 },
  };
  ctx.setWaFilter('scope', 'all');
  await new Promise((r) => setImmediate(r));

  assert.equal(calls.list[1], 'year=all');
  assert.equal(calls.summary[1], 'year=all');

  const htmlAll = dom.content.innerHTML;
  assert.ok(htmlAll.includes('۶ بازدید (همه سال‌ها)'), 'all-years scope must be labeled explicitly');
  assert.ok(htmlAll.includes('در ۶ بازدید (همه سال‌ها):'), 'attendance footer must label all-years scope');
  assert.ok(htmlAll.includes('۹۴٫۵٪'), '52 of 55 attendance must render as ۹۴٫۵٪');
  assert.ok(htmlAll.includes('۵۲ از ۵۵'), '52 of 55 numerator/denominator must be displayed');
  assert.ok(!htmlAll.includes('۹۵٪'), 'must NOT round 52/55 to integer ۹۵٪');
  assert.ok(htmlAll.includes('بازدید سال قبل ۱۴۰۴'));
  assert.ok(htmlAll.includes('بازدید سال ۱۴۰۳'));

  // Stored fixture data must remain completely unmutated
  assert.deepEqual(mixedWalkarounds, snapshotBefore);
});

test('api.js appends active S.year to walkarounds and walkaroundSummary unless year= is explicitly provided', () => {
  const apiSrc = fs.readFileSync(API_JS_PATH, 'utf8');
  assert.ok(apiSrc.includes("this.wy('/walkarounds', q)"), 'API.walkarounds must route through this.wy when year is omitted');
  assert.ok(apiSrc.includes("this.wy('/walkarounds/summary', q)"), 'API.walkaroundSummary must route through this.wy when year is omitted');
  assert.ok(apiSrc.includes("/(?:^|&)year=/.test"), 'API walkarounds methods must preserve explicit year=all without duplicating year=');
});
