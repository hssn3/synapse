'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

// Isolate SQLite on a temporary directory BEFORE requiring database/route modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-checklists-zero-q-'));
process.env.DATA_DIR = tmpDir;
process.env.DB_DIR = path.join(tmpDir, 'database');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'synapse-test-jwt-secret-checklists';

const { db } = require('../src/config/database-sqlite');
const checklistsRouter = require('../src/modules/quality/checklists.routes');
const reminders = require('../src/services/reminders');

const ROOT = path.resolve(__dirname, '..');
const BANK_PATH = path.join(ROOT, 'public/js/views/quality/checklists-bank.js');
const WALK_LIB_PATH = path.join(ROOT, 'public/js/views/quality/walkarounds-library.js');

const WALK_LIB_SRC = fs.readFileSync(WALK_LIB_PATH, 'utf8');
const CHK_HELPERS_MARKER = '// ==================== بانک چک‌لیست‌ها ====================';
const CHK_HELPERS_IDX = WALK_LIB_SRC.indexOf(CHK_HELPERS_MARKER);
assert.ok(CHK_HELPERS_IDX >= 0, 'walkarounds-library.js must contain checklists helper section');
const REAL_CHK_HELPERS_SRC = WALK_LIB_SRC.slice(CHK_HELPERS_IDX);

test.after(() => {
  try { db.close(); } catch { /* ignore */ }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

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

function createSandbox(overrides = {}) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  const toasts = [];
  const apiCalls = [];
  let fillRendered = 0;

  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '' }),
    S: {
      page: 'checklists',
      sections: [],
      user: { permissions: ['submit_checklists', 'manage_checklists'] },
    },
    fa: (n) => String(n),
    esc: (s) => String(s == null ? '' : s),
    jsArg: (s) => String(s == null ? '' : s),
    ic: () => '',
    help: () => '',
    drowNext: () => 'd1',
    drowBtn: () => '',
    drowRow: () => '',
    dp: () => '',
    exBdg: () => '',
    exBanner: () => '',
    pathCards: () => '',
    faDateISO: (s) => s || '',
    faDateTime: (s) => s || '',
    fixText: (s) => s || '',
    toast: (msg, isErr) => { toasts.push({ msg, isErr: !!isErr }); },
    document: { querySelectorAll: () => [] },
    drawChkFill: () => { fillRendered++; },
    API: {
      checklist: async (id) => {
        apiCalls.push({ fn: 'checklist', id });
        return {
          checklist: { id, title: 'تست چک‌لیست', status: 'draft', cadence: 'ondemand' },
          domains: [],
          items: [],
          measurers: [],
        };
      },
      checklistSubmissions: async (id) => {
        apiCalls.push({ fn: 'checklistSubmissions', id });
        return { submissions: [] };
      },
    },
    ...overrides,
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(REAL_CHK_HELPERS_SRC, ctx, { filename: 'walkarounds-library.js#checklists' });
  const src = fs.readFileSync(BANK_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'checklists-bank.js' });
  return {
    ctx,
    dom,
    toasts,
    apiCalls,
    getFillRendered: () => fillRendered,
  };
}

test('drawChkList labels 0-question checklists clearly and disables submit button while keeping populated rows active', () => {
  const { ctx, dom } = createSandbox();

  vm.runInContext(`
    CHK.list = [
      {
        id: 'chk-empty-1',
        checklist_code: 'CHK-LM-01',
        title: 'لیست تجهیزات ضروری اورژانس + پشتیبان',
        status: 'draft',
        cadence: 'ondemand',
        item_count: 0,
        domain_count: 0,
        submission_count: 0
      },
      {
        id: 'chk-full-1',
        checklist_code: 'CL-01',
        title: 'چک‌لیست پایش بهداشت دست',
        status: 'active',
        cadence: 'monthly',
        item_count: 12,
        domain_count: 2,
        submission_count: 3
      }
    ];
    drawChkList();
  `, ctx);

  const html = dom.content.innerHTML;
  const rows = html.split('<tr>').slice(2); // skip thead header row
  assert.equal(rows.length, 2, 'Should render exactly 2 checklist rows');

  const emptyRow = rows[0];
  const fullRow = rows[1];

  // 0-question draft row: clear label + disabled submit button (no onclick)
  assert.ok(
    emptyRow.includes('پیش‌نویس — بدون سؤال'),
    '0-question draft row must display «پیش‌نویس — بدون سؤال» status badge'
  );
  assert.ok(
    emptyRow.includes('disabled aria-disabled="true"'),
    '0-question row must disable the submit evaluation button'
  );
  assert.ok(
    !emptyRow.includes("fillChecklist('chk-empty-1')"),
    '0-question row must not attach an active fillChecklist onclick handler'
  );

  // Populated row: untouched status badge + active clickable submit button
  assert.ok(
    fullRow.includes('>فعال</span>'),
    'Populated active row must preserve «فعال» status label without «بدون سؤال»'
  );
  assert.ok(
    !fullRow.includes('بدون سؤال'),
    'Populated row must not show «بدون سؤال»'
  );
  assert.ok(
    fullRow.includes(`<button class="tgl" onclick="fillChecklist('chk-full-1')">✎ ثبت ارزیابی</button>`),
    'Populated row must keep active clickable «✎ ثبت ارزیابی» button'
  );
});

test('fillChecklist and loadChkDetail block entering fill mode for 0-question checklists', async () => {
  const { ctx, toasts, apiCalls, getFillRendered } = createSandbox();

  vm.runInContext(`
    CHK.list = [
      { id: 'chk-empty-1', title: 'ارزیابی دارودهی (۲۸ بند)', status: 'draft', item_count: 0 },
      { id: 'chk-full-1', title: 'بهداشت دست', status: 'active', item_count: 5 }
    ];
    CHK.view = 'list';
    fillChecklist('chk-empty-1');
  `, ctx);

  assert.equal(vm.runInContext('CHK.view', ctx), 'list', 'CHK.view must not switch to fill for 0-question checklist');
  assert.equal(apiCalls.length, 0, 'API.checklist should not be called when blocked from list');
  assert.equal(toasts.length, 1, 'User must receive a clear Persian toast notice');
  assert.equal(toasts[0].isErr, true);
  assert.ok(toasts[0].msg.includes('سؤالی ندارد'));

  // Direct loadChkDetail(..., 'fill') guard when API returns 0 items
  await vm.runInContext(`loadChkDetail('chk-direct-empty', 'fill')`, ctx);
  assert.equal(getFillRendered(), 0, 'drawChkFill must never render for 0-question checklist');
  assert.equal(vm.runInContext('CHK.view', ctx), 'detail', 'Should fall back cleanly to detail view');
  assert.ok(toasts.length >= 2 && toasts[1].isErr === true);
});

test('drawChkDetail disables evaluation actions and shows «پیش‌نویس — بدون سؤال» when checklist has 0 questions, and keeps active controls when questions exist', () => {
  const { ctx, dom } = createSandbox();

  // Case 1: 0-question detail view
  vm.runInContext(`
    CHK.current = { id: 'chk-empty-1', checklist_code: 'CHK-LM-01', title: 'چک‌لیست تست', status: 'draft', cadence: 'ondemand' };
    CHK.domains = [];
    CHK.items = [];
    CHK.subs = [];
    CHK.measurerRows = [];
    drawChkDetail();
  `, ctx);

  const emptyHtml = dom.content.innerHTML;
  assert.ok(emptyHtml.includes('پیش‌نویس — بدون سؤال'), 'Detail header must show «پیش‌نویس — بدون سؤال»');
  assert.ok(emptyHtml.includes('disabled aria-disabled="true"'), 'Detail header must disable submit button when 0 questions');
  assert.ok(!emptyHtml.includes("fillChecklist('chk-empty-1'"), 'Detail view must have no active fillChecklist actions when 0 questions');

  // Case 2: Populated detail view
  vm.runInContext(`
    CHK.current = { id: 'chk-full-1', checklist_code: 'CL-01', title: 'چک‌لیست فعال', status: 'active', cadence: 'monthly' };
    CHK.domains = [];
    CHK.items = [{ id: 'q1', question_text: 'سؤال اول', answer_type: 'yes_no', weight: 1 }];
    CHK.subs = [];
    CHK.measurerRows = [];
    drawChkDetail();
  `, ctx);

  const fullHtml = dom.content.innerHTML;
  assert.ok(fullHtml.includes('>فعال</span>'), 'Populated detail header must preserve «فعال» status');
  assert.ok(!fullHtml.includes('بدون سؤال'), 'Populated detail header must not include «بدون سؤال»');
  assert.ok(fullHtml.includes("onclick=\"fillChecklist('chk-full-1')\""), 'Populated detail header must keep active submit button');
});

test('0-question periodic checklists never show «در انتظار تکمیل» or deadline countdown in list, detail, or due panel while populated periodic checklists keep countdown intact', () => {
  const { ctx, dom } = createSandbox();

  // Defensive check: even if a payload has periodic due/due_soon/last_day with days_left,
  // 0-question checklists must suppress «در انتظار تکمیل» and all deadline countdown/urgency.
  vm.runInContext(`
    CHK.list = [
      {
        id: 'chk-005',
        checklist_code: 'CL-005',
        title: 'تست چک‌لیست شش‌ماهه بدون سؤال',
        status: 'draft',
        cadence: 'biannual',
        item_count: 0,
        domain_count: 0,
        submission_count: 0,
        due: { cadence: 'biannual', periodic: false, state: 'draft_empty', days_left: null, previous_period_missed: false }
      },
      {
        id: 'chk-006',
        checklist_code: 'CL-006',
        title: 'تست چک‌لیست سالانه بدون سؤال (گارد کلاینت)',
        status: 'draft',
        cadence: 'annual',
        item_count: 0,
        domain_count: 0,
        submission_count: 0,
        due: { cadence: 'annual', periodic: true, state: 'due', days_left: 80, period_start: '2026-03-21', period_end: '2027-03-20', previous_period_missed: true }
      },
      {
        id: 'chk-030',
        checklist_code: 'CL-030',
        title: 'تست چک‌لیست ماهانه بدون سؤال (گارد فوریت)',
        status: 'active',
        cadence: 'monthly',
        item_count: 0,
        domain_count: 0,
        submission_count: 0,
        due: { cadence: 'monthly', periodic: true, state: 'due_soon', days_left: 3, period_start: '2026-12-22', period_end: '2027-01-20', previous_period_missed: true }
      },
      {
        id: 'chk-pop-1',
        checklist_code: 'CL-EX-003',
        title: 'تست چک‌لیست ماهانه دارای سؤال',
        status: 'active',
        cadence: 'monthly',
        item_count: 8,
        domain_count: 2,
        submission_count: 1,
        due: { cadence: 'monthly', periodic: true, state: 'due', days_left: 14, period_start: '2026-12-22', period_end: '2027-01-20', previous_period_missed: false }
      }
    ];
    drawChkList();
  `, ctx);

  const listHtml = dom.content.innerHTML;
  const rows = listHtml.split('<tr>').slice(2);
  assert.equal(rows.length, 4, 'Should render 4 rows');

  for (let i = 0; i < 3; i++) {
    const r = rows[i];
    assert.ok(r.includes('پیش‌نویس — بدون سؤال'), `0-question row #${i} must display «پیش‌نویس — بدون سؤال»`);
    assert.ok(!r.includes('در انتظار تکمیل'), `0-question row #${i} must NOT show «در انتظار تکمیل»`);
    assert.ok(!r.includes('مهلت نزدیک است'), `0-question row #${i} must NOT show «مهلت نزدیک است»`);
    assert.ok(!r.includes('امروز آخرین مهلت'), `0-question row #${i} must NOT show «امروز آخرین مهلت»`);
    assert.ok(!r.includes('روز مانده'), `0-question row #${i} must NOT show deadline countdown`);
  }

  const popRow = rows[3];
  assert.ok(popRow.includes('>فعال</span>'), 'Populated periodic row must keep «فعال» status');
  assert.ok(popRow.includes('در انتظار تکمیل (14 روز مانده)'), 'Populated periodic row must keep «در انتظار تکمیل» and countdown');

  // chkDueBadge must return empty string for draft_empty even if periodic were mistakenly true
  assert.equal(
    vm.runInContext(`chkDueBadge({ periodic: true, state: 'draft_empty', days_left: 5 })`, ctx),
    '',
    'chkDueBadge must suppress draft_empty state'
  );

  // Detail view & chkDuePanel for 0-question periodic checklist (even with stale periodic due object)
  const panelZero = vm.runInContext(`
    CHK.current = {
      id: 'chk-030',
      checklist_code: 'CL-030',
      title: 'تست چک‌لیست ماهانه بدون سؤال',
      status: 'draft',
      cadence: 'monthly',
      item_count: 0,
      due: { cadence: 'monthly', periodic: true, state: 'last_day', days_left: 0, period_start: '2026-12-22', period_end: '2027-01-20', previous_period_missed: true }
    };
    CHK.domains = [];
    CHK.items = [];
    CHK.subs = [];
    CHK.measurerRows = [];
    drawChkDetail();
    chkDuePanel(CHK.current);
  `, ctx);

  const detailZero = dom.content.innerHTML;
  for (const [label, html] of [['detailZero', detailZero], ['panelZero', panelZero]]) {
    assert.ok(html.includes('پیش‌نویس — بدون سؤال'), `${label} must show «پیش‌نویس — بدون سؤال»`);
    assert.ok(!html.includes('در انتظار تکمیل'), `${label} must NOT show «در انتظار تکمیل»`);
    assert.ok(!html.includes('در انتظار ارزیابی'), `${label} must NOT show «در انتظار ارزیابی»`);
    assert.ok(!html.includes('امروز آخرین مهلت'), `${label} must NOT show «امروز آخرین مهلت»`);
    assert.ok(!html.includes('امروز پایان مهلت است'), `${label} must NOT show deadline expiry urgency`);
    assert.ok(!html.includes('روز مانده'), `${label} must NOT show countdown days`);
    assert.ok(!html.includes('دوره‌ی قبل بدون تکمیل گذشت'), `${label} must NOT show missed-period warning`);
  }

  // Detail view & chkDuePanel for populated periodic checklist must preserve countdown & due badge
  const panelPop = vm.runInContext(`
    CHK.current = {
      id: 'chk-pop-1',
      checklist_code: 'CL-EX-003',
      title: 'تست چک‌لیست ماهانه دارای سؤال',
      status: 'active',
      cadence: 'monthly',
      item_count: 2,
      due: { cadence: 'monthly', periodic: true, state: 'due', days_left: 14, period_start: '2026-12-22', period_end: '2027-01-20', previous_period_missed: false }
    };
    CHK.domains = [];
    CHK.items = [{ id: 'q1', question_text: 'سؤال تست ۱', answer_type: 'yes_no', weight: 1 }];
    CHK.subs = [];
    CHK.measurerRows = [];
    drawChkDetail();
    chkDuePanel(CHK.current);
  `, ctx);

  const detailPop = dom.content.innerHTML;
  assert.ok(detailPop.includes('در انتظار تکمیل (14 روز مانده)'), 'Populated detail view must preserve due badge with countdown');
  assert.ok(detailPop.includes('14 روز'), 'Populated detail view must preserve remaining days readout');
  assert.ok(panelPop.includes('در انتظار تکمیل (14 روز مانده)'), 'Populated chkDuePanel must preserve due badge with countdown');
});

test('backend /checklists, /checklists/:id, and checklistDueItems suppress due/countdown for 0-question checklists and preserve them for populated checklists', () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      hospital_id TEXT,
      full_name TEXT,
      department TEXT,
      email TEXT,
      is_active INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS accreditation_sections (
      id TEXT PRIMARY KEY,
      code TEXT,
      title TEXT
    );
    CREATE TABLE IF NOT EXISTS controlled_documents (
      id TEXT PRIMARY KEY,
      hospital_id TEXT,
      title TEXT,
      doc_code TEXT,
      doc_type TEXT,
      status TEXT,
      version_no INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS nursing_wards (
      id TEXT PRIMARY KEY,
      hospital_id TEXT,
      title TEXT,
      sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS checklists (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL,
      title TEXT NOT NULL,
      checklist_code TEXT,
      completion_type TEXT DEFAULT 'per_department',
      status TEXT DEFAULT 'draft',
      has_domains INTEGER DEFAULT 0,
      has_baseline INTEGER DEFAULT 0,
      is_public INTEGER DEFAULT 0,
      section_id TEXT,
      parent_document_id TEXT,
      purpose TEXT,
      baseline_info TEXT,
      version_no INTEGER DEFAULT 1,
      updated_at TEXT DEFAULT (datetime('now')),
      is_example INTEGER DEFAULT 0,
      cadence TEXT DEFAULT 'ondemand',
      created_by TEXT
    );
    CREATE TABLE IF NOT EXISTS checklist_domains (
      id TEXT PRIMARY KEY,
      hospital_id TEXT,
      checklist_id TEXT NOT NULL,
      title TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS checklist_items (
      id TEXT PRIMARY KEY,
      hospital_id TEXT,
      checklist_id TEXT NOT NULL,
      domain_id TEXT,
      question_text TEXT NOT NULL,
      answer_type TEXT DEFAULT 'yes_no',
      weight REAL DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS checklist_measurers (
      id TEXT PRIMARY KEY,
      hospital_id TEXT,
      checklist_id TEXT NOT NULL,
      user_id TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS checklist_submissions (
      id TEXT PRIMARY KEY,
      hospital_id TEXT,
      checklist_id TEXT NOT NULL,
      submitted_at TEXT
    );
  `);

  const HID = 'hosp-chk-test-1';
  const UID = 'user-chk-test-1';
  db.prepare('INSERT INTO users (id, hospital_id, full_name, department) VALUES (?, ?, ?, ?)')
    .run(UID, HID, 'مدیر بهبود کیفیت (تست)', 'دفتر بهبود کیفیت');

  const insChk = db.prepare(`
    INSERT INTO checklists (id, hospital_id, title, checklist_code, status, cadence, is_example, created_by)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `);
  // 0-question periodic checklists (draft & even an active daily edge case)
  insChk.run('c-empty-biannual', HID, 'تست بدون سؤال شش‌ماهه', 'CL-005', 'draft', 'biannual', UID);
  insChk.run('c-empty-annual', HID, 'تست بدون سؤال سالانه', 'CL-006', 'draft', 'annual', UID);
  insChk.run('c-empty-monthly', HID, 'تست بدون سؤال ماهانه', 'CL-030', 'draft', 'monthly', UID);
  insChk.run('c-empty-active-daily', HID, 'تست بدون سؤال روزانه فعال', 'CL-EMPTY-D', 'active', 'daily', UID);
  // Populated periodic checklists
  insChk.run('c-pop-monthly', HID, 'تست دارای سؤال ماهانه', 'CL-POP-M', 'active', 'monthly', UID);
  insChk.run('c-pop-daily', HID, 'تست دارای سؤال روزانه', 'CL-POP-D', 'active', 'daily', UID);

  const insItem = db.prepare(`
    INSERT INTO checklist_items (id, hospital_id, checklist_id, question_text, answer_type, is_active, sort_order)
    VALUES (?, ?, ?, ?, 'yes_no', 1, ?)
  `);
  insItem.run('it-m-1', HID, 'c-pop-monthly', 'سؤال تست ماهانه ۱', 0);
  insItem.run('it-m-2', HID, 'c-pop-monthly', 'سؤال تست ماهانه ۲', 1);
  insItem.run('it-d-1', HID, 'c-pop-daily', 'سؤال تست روزانه ۱', 0);

  const listHandler = getRouteHandler(checklistsRouter, '/checklists', 'get');
  const detailHandler = getRouteHandler(checklistsRouter, '/checklists/:id', 'get');

  const listRes = invokeHandler(listHandler, {
    hospitalId: HID,
    user: { id: UID },
    query: {},
  });
  assert.equal(listRes.statusCode, 200);
  assert.equal(listRes.body.checklists.length, 6);

  const byId = Object.fromEntries(listRes.body.checklists.map((c) => [c.id, c]));

  for (const emptyId of ['c-empty-biannual', 'c-empty-annual', 'c-empty-monthly', 'c-empty-active-daily']) {
    const row = byId[emptyId];
    assert.equal(row.item_count, 0);
    assert.equal(row.due.periodic, false, `${emptyId} must not be marked periodic in due`);
    assert.equal(row.due.state, 'draft_empty', `${emptyId} must report state=draft_empty`);
    assert.equal(row.due.days_left, null, `${emptyId} must not carry a days_left countdown`);
    assert.equal(row.due.previous_period_missed, false, `${emptyId} must not flag previous_period_missed`);
  }

  for (const popId of ['c-pop-monthly', 'c-pop-daily']) {
    const row = byId[popId];
    assert.ok(row.item_count > 0);
    assert.equal(row.due.periodic, true, `${popId} must preserve periodic=true`);
    assert.ok(['due', 'due_soon', 'last_day'].includes(row.due.state), `${popId} must preserve active due state`);
    assert.equal(typeof row.due.days_left, 'number', `${popId} must preserve numeric days_left`);
  }

  // Detail endpoint verification
  const emptyDetail = invokeHandler(detailHandler, {
    hospitalId: HID,
    user: { id: UID },
    params: { id: 'c-empty-monthly' },
  });
  assert.equal(emptyDetail.statusCode, 200);
  assert.equal(emptyDetail.body.checklist.item_count, 0);
  assert.equal(emptyDetail.body.checklist.due.periodic, false);
  assert.equal(emptyDetail.body.checklist.due.state, 'draft_empty');
  assert.equal(emptyDetail.body.checklist.due.days_left, null);

  const popDetail = invokeHandler(detailHandler, {
    hospitalId: HID,
    user: { id: UID },
    params: { id: 'c-pop-monthly' },
  });
  assert.equal(popDetail.statusCode, 200);
  assert.equal(popDetail.body.checklist.item_count, 2);
  assert.equal(popDetail.body.checklist.due.periodic, true);
  assert.equal(typeof popDetail.body.checklist.due.days_left, 'number');

  // Reminders guard: 0-question active daily checklist must NOT produce a checklist_due reminder,
  // while populated active daily checklist MUST produce one.
  if (typeof reminders.dueItems === 'function') {
    const due = reminders.dueItems(HID, [{ rule_type: 'checklist_due', days_before: 7 }]);
    const dueIds = due.map((x) => x.target_id);
    assert.ok(!dueIds.includes('c-empty-active-daily'), '0-question checklist must never generate checklist_due reminder');
    assert.ok(!dueIds.includes('c-empty-monthly'), '0-question draft checklist must never generate checklist_due reminder');
    assert.ok(dueIds.includes('c-pop-daily'), 'Populated active daily checklist must still generate checklist_due reminder');
  }
});
