'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const GEN6_EXEC_PATH = path.join(ROOT, 'public/js/gen6-executive.js');
const DASH_DIV_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-divisions.js');
const DASH_HUBS_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-hubs.js');

test('#acc (gen6-executive) patient safety KPI explicitly states hospital-wide weighted scope without altering calculations', () => {
  const src = fs.readFileSync(GEN6_EXEC_PATH, 'utf8');

  // Clear Persian scope label for both NA > 0 and NA === 0 branches
  assert.ok(
    src.includes("'انطباق ایمنی بیمار — درصد وزنی کل بیمارستان (' + faNum(safetyTotal) + ' قابل ارزیابی از ' + faNum(safetyBook) + ' کتاب · ' + faNum(safetyNa) + ' NA: کاربرد ندارد)'"),
    'gen6-executive.js must clarify hospital-wide weighted scope in safetyLabel (NA > 0 branch)'
  );
  assert.ok(
    src.includes("'انطباق ایمنی بیمار — درصد وزنی کل بیمارستان (' + faNum(safetyTotal) + ' سنجه)'"),
    'gen6-executive.js must clarify hospital-wide weighted scope in safetyLabel (NA === 0 branch)'
  );
  assert.ok(
    src.includes('دامنه: کل بیمارستان (وزنی: کامل=۱، نسبی=۰٫۵)'),
    'gen6-executive.js must clarify hospital-wide weighted basis in the patient safety KPI hint'
  );

  // Calculations and book denominator untouched
  assert.ok(src.includes('var safetyBook = 121;'), 'safetyBook constant must remain 121');
  assert.ok(src.includes('faNum(ps.weighted_pct)'), 'weighted_pct rendering must remain untouched');
});

test('#dash (dashboard-divisions) patient safety card explicitly states role/hospital scope and unweighted full-compliance basis without altering math', () => {
  const dashSrc = fs.readFileSync(DASH_DIV_PATH, 'utf8');
  const hubsSrc = fs.readFileSync(DASH_HUBS_PATH, 'utf8');

  // Scope detection based on roleScope() without changing calculation logic
  assert.ok(
    dashSrc.includes("const safetyIsFullScope = (typeof roleScope === 'function') && roleScope() === '*';"),
    'dashboard-divisions.js must detect hospital-wide vs role-scoped safety scope via roleScope()'
  );
  assert.ok(
    dashSrc.includes("const safetyScopeTag = safetyIsFullScope ? 'دامنه کل بیمارستان' : 'دامنه سمت شما';"),
    'dashboard-divisions.js must define Persian safetyScopeTag for full vs role scope'
  );
  assert.ok(
    dashSrc.includes("const safetyScopePath = safetyIsFullScope ? 'کل بیمارستان' : 'مسیر سمت شما';"),
    'dashboard-divisions.js must define Persian safetyScopePath for full vs role scope'
  );

  // Explicit scope + calculation basis labels in KPI card and donut summary
  assert.ok(
    dashSrc.includes('<span class="kpi-title">ایمنی بیمار (${safetyScopeTag}) ${help(\'safety\')}</span>'),
    '#dash safety KPI title must display safetyScopeTag'
  );
  assert.ok(
    dashSrc.includes('<span>سنجه‌های ایمنی قابل ارزیابی ${safetyScopePath} · فقط انطباق کامل (بدون وزن)</span>'),
    '#dash safety KPI footer must clarify scope path and unweighted full-compliance basis'
  );
  assert.ok(
    dashSrc.includes('سنجه‌های ایمنی بیمار (${safetyScopeTag}): <b style="color:var(--gdl)">${fa(st.sfF)} از ${fa(st.sfT)}</b> انطباق کامل (بدون وزن)'),
    '#dash donut safety line must clarify scope and unweighted full-compliance basis'
  );

  // Calculation logic remains completely untouched
  assert.ok(
    dashSrc.includes('const sfPct = st.sfT ? Math.round(st.sfF / st.sfT * 100) : 0;'),
    '#dash sfPct formula must remain untouched'
  );
  assert.ok(
    hubsSrc.includes("if(sf){ sfT++; if(s==='full_compliant') sfF++; }"),
    'dashboard-hubs.js calc() safety counting logic must remain untouched'
  );
});

test('kartabl my-work and #errors pending error counts use one unified evaluation_status definition and clear Jalali year scope on isolated SQLite DB', () => {
  const Database = require('better-sqlite3');
  const dbModPath = require.resolve(path.join(ROOT, 'src/config/database-sqlite'));
  const myWorkModPath = require.resolve(path.join(ROOT, 'src/services/my-work'));
  const dutiesModPath = require.resolve(path.join(ROOT, 'src/services/role-duties'));
  const remModPath = require.resolve(path.join(ROOT, 'src/services/reminders'));
  const savedCache = {
    [dbModPath]: require.cache[dbModPath],
    [myWorkModPath]: require.cache[myWorkModPath],
    [dutiesModPath]: require.cache[dutiesModPath],
    [remModPath]: require.cache[remModPath],
  };

  const memDb = new Database(':memory:');
  try {
    memDb.exec(`
      CREATE TABLE medical_error_reports (
        id TEXT PRIMARY KEY,
        hospital_id TEXT NOT NULL,
        status TEXT DEFAULT 'new',
        evaluation_status TEXT DEFAULT 'در انتظار بررسی',
        created_at TEXT NOT NULL
      );
    `);
    const ins = memDb.prepare(
      'INSERT INTO medical_error_reports (id, hospital_id, status, evaluation_status, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    // سال ۱۴۰۵ (۲۰۲۶-۰۳-۲۱ تا ۲۰۲۷-۰۳-۲۱): ۵ گزارش کل، ۳ مورد در انتظار بررسی
    ins.run('e1', 'h-test-1', 'new', 'در انتظار بررسی', '2026-06-10 10:00:00');
    ins.run('e2', 'h-test-1', 'closed', 'در انتظار بررسی', '2026-07-12 10:00:00');
    ins.run('e3', 'h-test-1', 'under_review', '', '2026-10-05 10:00:00');
    ins.run('e4', 'h-test-1', 'new', 'در حال بررسی', '2026-12-01 10:00:00');
    ins.run('e5', 'h-test-1', 'reviewed', 'بسته‌شده', '2026-05-01 10:00:00');
    // سال ۱۴۰۴ (۲۰۲۵-۰۳-۲۱ تا ۲۰۲۶-۰۳-۲۱): ۳ گزارش کل، ۲ مورد در انتظار بررسی
    ins.run('e6', 'h-test-1', 'reported', 'در انتظار بررسی', '2025-07-15 10:00:00');
    ins.run('e7', 'h-test-1', 'closed', 'در انتظار بررسی', '2025-11-20 10:00:00');
    ins.run('e8', 'h-test-1', 'new', 'بسته‌شده', '2025-09-10 10:00:00');
    // بیمارستان دیگر (نباید در شمارش بیاید)
    ins.run('e9', 'h-other', 'new', 'در انتظار بررسی', '2026-08-01 10:00:00');

    // ساخت mock ایزوله برای database-sqlite
    require.cache[dbModPath] = {
      id: dbModPath,
      filename: dbModPath,
      loaded: true,
      exports: {
        db: memDb,
        query: (sql, params = []) => ({ rows: memDb.prepare(sql).all(...params) }),
      },
    };
    delete require.cache[myWorkModPath];
    delete require.cache[dutiesModPath];
    delete require.cache[remModPath];

    const { myWork, getMedicalErrorCounts } = require(myWorkModPath);

    // بررسی شمارش واحد سال ۱۴۰۵ (مبنای evaluation_status، نه status IN ('new','reported') که ۴ می‌داد)
    const c1405 = getMedicalErrorCounts('h-test-1', 1405);
    assert.deepEqual(c1405, {
      year: '1405',
      total_year: 5,
      total_all: 8,
      pending_review_year: 3,
      pending_review_all: 5,
    });

    const work1405 = myWork({
      hospitalId: 'h-test-1',
      userId: 'u-qm-test',
      roleCode: 'quality_manager',
      perms: ['manage_medical_error_reports'],
      year: 1405,
    });
    const sig1405 = work1405.today.find(i => i.key === 'error_triage_pending');
    assert.ok(sig1405, 'error_triage_pending signal must exist for quality manager');
    assert.equal(sig1405.count, c1405.pending_review_year, 'Kartabl count must match #errors pending_review_year (3, not legacy 4)');
    assert.equal(sig1405.title, '{n} خطای در انتظار بررسی — سال ۱۴۰۵');
    assert.ok(sig1405.why.includes('سال ۱۴۰۵'), 'Kartabl subtitle must state Jalali year scope');
    assert.ok(sig1405.why.includes('کل تاریخچه: ۵ از ۸'), 'Kartabl subtitle must transparently disclose all-history pending count');

    // بررسی سال ۱۴۰۴
    const work1404 = myWork({
      hospitalId: 'h-test-1',
      userId: 'u-qm-test',
      roleCode: 'quality_manager',
      perms: ['manage_medical_error_reports'],
      year: 1404,
    });
    const sig1404 = work1404.today.find(i => i.key === 'error_triage_pending');
    assert.equal(sig1404.count, 2);
    assert.equal(sig1404.title, '{n} خطای در انتظار بررسی — سال ۱۴۰۴');

    // بررسی سال بدون خطای در انتظار (۱۴۰۶) اما با خطای باز در سال‌های قبل
    const work1406 = myWork({
      hospitalId: 'h-test-1',
      userId: 'u-qm-test',
      roleCode: 'quality_manager',
      perms: ['manage_medical_error_reports'],
      year: 1406,
    });
    const sig1406 = work1406.today.find(i => i.key === 'error_triage_pending');
    assert.equal(sig1406.count, 5);
    assert.ok(sig1406.title.includes('کل تاریخچه (سال‌های قبل از ۱۴۰۶)'));
  } finally {
    memDb.close();
    for (const [k, v] of Object.entries(savedCache)) {
      if (v) require.cache[k] = v;
      else delete require.cache[k];
    }
  }
});

test('routes and frontend API consistently wire unified medical error counts without legacy status IN (new, reported)', () => {
  const myWorkSrc = fs.readFileSync(path.join(ROOT, 'src/services/my-work.js'), 'utf8');
  const fmeaRoutesSrc = fs.readFileSync(path.join(ROOT, 'src/modules/quality/fmea-errors.routes.js'), 'utf8');
  const legacyRoutesSrc = fs.readFileSync(path.join(ROOT, 'src/modules/core/assistant-legacy.routes.js'), 'utf8');
  const apiSrc = fs.readFileSync(path.join(ROOT, 'public/js/api.js'), 'utf8');

  assert.ok(!myWorkSrc.includes("status IN ('new','reported')"), 'my-work.js must not use divergent legacy status filter');
  assert.ok(!fmeaRoutesSrc.includes("status IN ('new','reported')"), 'fmea-errors.routes.js must not use divergent legacy status filter');
  assert.ok(fmeaRoutesSrc.includes('getMedicalErrorCounts('), 'fmea-errors.routes.js must use shared getMedicalErrorCounts');
  assert.ok(legacyRoutesSrc.includes('year: req.query && req.query.year'), '/my-work route must pass active Jalali year');
  assert.ok(apiSrc.includes("myWork() { return this.get(this.wy('/my-work')); }"), 'API.myWork() must send active Jalali year query param');
});
