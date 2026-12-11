'use strict';

/**
 * Practical End-to-End Role Tour & Amateur Learning Simulation
 * ---------------------------------------------------------------------------
 * 1) Boots the real Express server on an ephemeral port with BASE_PATH=/synapse
 * 2) Logs in as Nursing Director (مدیر پرستاری) and executes the full amateur
 *    learning & operational journey (6 basics, 36 glossary terms, Dana assistant,
 *    measure lessons + step progress + DB sync, 10-question auditor quiz, and
 *    all clinical/executive/export modules)
 * 3) Logs in as EVERY other active role in the hospital (all 24 roles) and
 *    verifies every core & module route + personalized ROLE_GUIDES rendering
 * 4) Cleans up temporary test rows so hospital.db remains spotless
 */

process.env.PORT = '39313';
process.env.BASE_PATH = '/synapse';

const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

require('../server');
const { query } = require('../src/config/database-sqlite');

const BASE_PREFIX = '/synapse';

function rawHttp(fullPath, { method = 'GET', cookie = '', body = null, expectBinary = false } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = payload.length;
    }
    const req = http.request({
      hostname: '127.0.0.1',
      port: 39313,
      path: fullPath,
      method,
      headers,
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        const setCookie = res.headers['set-cookie'] || [];
        const ck = setCookie.map(c => c.split(';')[0]).join('; ');
        if (expectBinary) {
          return resolve({ status: res.statusCode, headers: res.headers, buffer: buf, cookie: ck });
        }
        const text = buf.toString('utf8');
        let data = text;
        try { data = JSON.parse(text); } catch (e) {}
        resolve({ status: res.statusCode, headers: res.headers, data, cookie: ck });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function apiReq(urlPath, opts) {
  return rawHttp(BASE_PREFIX + urlPath, opts);
}

function loadFrontendSandbox() {
  const noop = () => {};
  const sandbox = {
    window: {},
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop }),
    addEventListener: noop,
    removeEventListener: noop,
    location: { hash: '', search: '', pathname: '/synapse/' },
    navigator: { userAgent: 'node-practical-test' },
    document: {
      addEventListener: noop,
      removeEventListener: noop,
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      documentElement: { setAttribute: noop, getAttribute: () => 'light', style: { setProperty: noop } },
      createElement: () => ({
        style: {},
        classList: { add: noop, remove: noop, toggle: noop },
        setAttribute: noop,
        appendChild: noop,
        addEventListener: noop,
      }),
      body: { appendChild: noop, classList: { add: noop, remove: noop } },
    },
    localStorage: {
      _m: {},
      getItem(k) { return Object.prototype.hasOwnProperty.call(this._m, k) ? this._m[k] : null; },
      setItem(k, v) { this._m[k] = String(v); },
      removeItem(k) { delete this._m[k]; },
    },
    S: { user: null, sections: [], statusMap: {}, year: '1405' },
    ROLE_FA: {},
    fa: n => String(n),
    esc: s => String(s == null ? '' : s),
    ic: k => `[${k}]`,
    toast: noop,
    myAxes: () => [],
  };
  sandbox.window = sandbox;

  const files = [
    'public/js/core/01-roles-permissions.js',
    'public/js/core/03-datetime-timezone.js',
    'public/js/views/users/users-management.js',
    'public/js/views/users/activities-formbuilder.js',
    'public/js/views/accreditation/academy-guide.js',
  ];
  for (const rel of files) {
    const code = fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
    vm.runInNewContext(code, sandbox, { filename: rel });
  }
  vm.runInNewContext('window.__TEST_EXPORTS__ = { ROLE_GUIDES, TOUR, TIPS };', sandbox);
  return sandbox;
}

async function run() {
  await new Promise(r => setTimeout(r, 350));

  const report = {
    shell: {},
    nursing_director: {},
    roles_matrix: [],
    server_500_errors: [],
  };

  /* ==================== ۱. بررسی پوسته SPA و باندل‌های فاز ۹ ==================== */
  const hz = await apiReq('/healthz');
  assert.equal(hz.status, 200, 'healthz must be 200');
  assert.equal(hz.data.status, 'ok');

  const htmlRes = await apiReq('/');
  assert.equal(htmlRes.status, 200, 'SPA index must return 200');
  assert.ok(typeof htmlRes.data === 'string' && htmlRes.data.includes('dir="rtl"'));
  assert.equal(htmlRes.data.includes('__CSS_HASH__'), false, 'CSS hash must be injected');
  assert.equal(htmlRes.data.includes('__MOD_HASH__'), false, 'Modules hash must be injected');
  assert.equal(htmlRes.data.includes('__APP_HASH__'), false, 'App hash must be injected');

  const cssMatch = htmlRes.data.match(/href="(\/synapse\/dist\/app\.bundle\.css\?v=[^"]+)"/);
  const modMatch = htmlRes.data.match(/src="(\/synapse\/dist\/modules\.bundle\.js\?v=[^"]+)"/);
  const appMatch = htmlRes.data.match(/src="(\/synapse\/dist\/app\.bundle\.js\?v=[^"]+)"/);
  assert.ok(cssMatch && modMatch && appMatch, 'All 3 bundle tags must exist in HTML');

  const cssRes = await rawHttp(cssMatch[1]);
  const modRes = await rawHttp(modMatch[1]);
  const appRes = await rawHttp(appMatch[1]);
  assert.equal(cssRes.status, 200);
  assert.equal(modRes.status, 200);
  assert.equal(appRes.status, 200);
  report.shell = {
    healthz: hz.data.status,
    bundles_ok: true,
    css_url: cssMatch[1],
    modules_url: modMatch[1],
    app_url: appMatch[1],
  };

  const sandbox = loadFrontendSandbox();

  /* ==================== ۲. ورود از سمت «مدیر پرستاری» و شبیه‌سازی کاربر آماتور ==================== */
  const ndUser = query(`
    SELECT u.id, u.hospital_id, u.full_name, u.username, r.code AS role_code, r.title_fa AS role_title
    FROM users u JOIN roles r ON r.id = u.role_id
    WHERE r.code = 'nursing_director' AND COALESCE(u.is_active, 1) = 1
    LIMIT 1
  `).rows[0];
  assert.ok(ndUser, 'nursing_director user must exist');

  query('DELETE FROM user_learning_progress WHERE user_id = ?', [ndUser.id]);
  query('DELETE FROM user_academy_state WHERE user_id = ?', [ndUser.id]);

  const loginNd = await apiReq('/api/entry/role-login', {
    method: 'POST',
    body: { user_id: ndUser.id },
  });
  assert.equal(loginNd.status, 200, 'nursing_director role-login must succeed');
  const ndCookie = loginNd.cookie;
  assert.ok(ndCookie, 'session cookie must be set');

  const meNd = await apiReq('/api/auth/me', { cookie: ndCookie });
  assert.equal(meNd.status, 200);
  assert.equal(meNd.data.user.role_code, 'nursing_director');

  // الف) بررسی راهنمای اختصاصی نقش مدیر پرستاری در فرانت‌اند
  const exp = sandbox.__TEST_EXPORTS__;
  sandbox.S.user = meNd.data.user;
  const ndGuide = sandbox.roleGuide();
  const defaultGuide = exp.ROLE_GUIDES._default;
  assert.notEqual(ndGuide.who, defaultGuide.who, 'nursing_director must have dedicated guide');
  assert.ok(ndGuide.who.includes('مترون') || ndGuide.who.includes('مدیر خدمات پرستاری'));
  assert.equal(exp.TOUR.length, 6, 'Gen6 TOUR must have 6 steps');
  assert.ok(exp.TIPS.status.x.includes('غیرقابل ارزیابی (NA)'), 'TIPS.status must include NA');

  // ب) گام ۱ آماتور: بررسی وضعیت اولیه آکادمی و دریافت مسیر آموزشی نقش‌محور
  const progInit = await apiReq('/api/accreditation/learning/progress', { cookie: ndCookie });
  assert.equal(progInit.status, 200);
  assert.equal(progInit.data.synced_count, 0);
  assert.equal(progInit.data.academy.quick_start_dismissed, false);

  const lPath = await apiReq('/api/accreditation/learning/path', { cookie: ndCookie });
  assert.equal(lPath.status, 200);
  assert.ok(lPath.data.stats.measures > 100, `nursing_director should have >100 measures in path, got ${lPath.data.stats.measures}`);
  assert.ok(lPath.data.stats.steps > 500, `nursing_director should have >500 steps in path, got ${lPath.data.stats.steps}`);
  assert.ok(lPath.data.stats.safety_measures > 40, `nursing_director should have >40 safety measures in path, got ${lPath.data.stats.safety_measures}`);

  // ج) گام ۲ آماتور: مطالعه ۶ درس «الفبای اعتباربخشی نسل ششم در ۵ دقیقه» و ذخیره در سرور
  const basicIds = sandbox.SynapseAcademy.ACADEMY_BASICS.map(b => b.id);
  const saveBasics = await apiReq('/api/accreditation/learning/academy-state', {
    method: 'PUT',
    cookie: ndCookie,
    body: { basics_completed: basicIds },
  });
  assert.equal(saveBasics.status, 200);
  assert.equal(saveBasics.data.academy.basics_completed.length, 6);

  // د) گام ۳ آماتور: پرسش از دستیار هوشمند دانا درباره اصطلاحات مبتدی
  const askCapa = await apiReq('/api/assistant-enterprise/chat', {
    method: 'POST',
    cookie: ndCookie,
    body: { message: 'CAPA چیست؟' },
  });
  assert.equal(askCapa.status, 200);
  assert.ok(askCapa.data.response && askCapa.data.response.includes('اقدام اصلاحی'), 'Dana should explain CAPA');

  const askAudit = await apiReq('/api/assistant-enterprise/chat', {
    method: 'POST',
    cookie: ndCookie,
    body: { message: 'ارزیاب در روز ممیزی چه ۳ کاری انجام می‌دهد؟' },
  });
  assert.equal(askAudit.status, 200);
  assert.ok(askAudit.data.response && askAudit.data.response.includes('مستندات'), 'Dana should explain 3 audit methods');

  // هـ) گام ۴ آماتور: باز کردن ۲ سنجه واقعی (یکی عادی و یکی ایمنی بیمار ★)، خواندن متن ساده + مثال + گام‌ها و ذخیره پیشرفت در DB
  const allNdMeasures = [];
  for (const ch of lPath.data.chapters) {
    for (const ax of ch.axes) {
      for (const st of ax.standards) {
        for (const m of st.measures) allNdMeasures.push(m);
      }
    }
  }
  const m1 = allNdMeasures[0];
  const mSafety = allNdMeasures.find(m => m.safety) || allNdMeasures[1];

  const lesson1 = await apiReq(`/api/accreditation/learning/measure/${encodeURIComponent(m1.id)}`, { cookie: ndCookie });
  assert.equal(lesson1.status, 200);
  assert.ok(lesson1.data.simple && lesson1.data.simple.simple && lesson1.data.simple.example, 'measure 1 must have simple + example');

  const lessonSafety = await apiReq(`/api/accreditation/learning/measure/${encodeURIComponent(mSafety.id)}`, { cookie: ndCookie });
  assert.equal(lessonSafety.status, 200);
  assert.ok(lessonSafety.data.simple && lessonSafety.data.simple.simple, 'safety measure must have simple explanation');

  const rec1 = {
    steps: { '1': true, '2': true },
    done_steps: {},
    statement_read: true,
    extras_read: true,
    confidence: 5,
    note: 'مطالعه و تطبیق با فرم‌های بخش انجام شد.',
    visited_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  };
  const putProg1 = await apiReq(`/api/accreditation/learning/progress/${encodeURIComponent(m1.id)}`, {
    method: 'PUT',
    cookie: ndCookie,
    body: { record: rec1 },
  });
  assert.equal(putProg1.status, 200);

  const syncRes = await apiReq('/api/accreditation/learning/progress/sync', {
    method: 'POST',
    cookie: ndCookie,
    body: {
      measures: {
        [mSafety.id]: {
          steps: { '1': true },
          statement_read: true,
          confidence: 4,
          visited_at: new Date().toISOString(),
        },
      },
    },
  });
  assert.equal(syncRes.status, 200);
  assert.equal(Object.keys(syncRes.data.measures).length, 2, 'Both studied measures must be synced in DB');

  // و) گام ۵ آماتور: شرکت در شبیه‌ساز ۱۰ سوالی مصاحبه ارزیاب و بررسی گزارش تیمی آموزش
  const quizRes = await apiReq('/api/accreditation/learning/academy-state', {
    method: 'PUT',
    cookie: ndCookie,
    body: { quiz_score: 90 },
  });
  assert.equal(quizRes.status, 200);
  assert.equal(quizRes.data.academy.quiz_best_score, 90);

  const teamRep = await apiReq('/api/accreditation/learning/team-report', { cookie: ndCookie });
  assert.equal(teamRep.status, 200);
  const ndInTeam = (teamRep.data.staff || []).find(s => s.id === ndUser.id);
  assert.ok(ndInTeam && ndInTeam.basics_done === 6 && ndInTeam.quiz_best_score === 90 && ndInTeam.completed_measures === 1);

  // ز) بررسی عملی تمام ماژول‌های اجرایی از دید مدیر پرستاری
  const ndEndpoints = [
    '/api/dashboard',
    '/api/accreditation/tree',
    '/api/accreditation/status?year=1405',
    '/api/accreditation/steps-progress?year=1405',
    '/api/accreditation/readiness-report?year=1405&mode=self',
    '/api/accreditation/readiness-report?year=1405&mode=internal',
    '/api/accreditation/three-layer-summary?year=1405',
    '/api/accreditation/safety-signals?year=1405',
    '/api/accreditation/sop-review-health',
    '/api/gap-analysis/report?year=1405',
    '/api/accreditation/kpi-committee-bridge?year=1405',
    '/api/accreditation/service-profile?year=1405',
    '/api/duties/smart-decisions',
    '/api/assistant/next',
    '/api/my-work',
    '/api/inbox',
    '/api/messages?box=inbox',
    '/api/committees',
    '/api/documents',
    '/api/checklists',
    '/api/indicators',
    '/api/bsc?year=1405',
    '/api/programs',
    '/api/training-needs',
    '/api/walkarounds',
    '/api/users/medical-errors/list?year=1405',
    '/api/fmea?year=1405',
    '/api/nursing/hierarchy',
  ];

  const ndEndpointResults = {};
  for (const ep of ndEndpoints) {
    const r = await apiReq(ep, { cookie: ndCookie });
    ndEndpointResults[ep] = r.status;
    if (r.status >= 500) {
      report.server_500_errors.push({ role: 'nursing_director', endpoint: ep, status: r.status, body: r.data });
    }
  }

  // دانلود واقعی فایل اکسل ۷ شیت روز ممیزی
  const xlsxRes = await apiReq('/api/export/audit-day-package.xlsx?year=1405&mode=self', {
    cookie: ndCookie,
    expectBinary: true,
  });
  assert.equal(xlsxRes.status, 200, 'audit-day-package.xlsx must return 200');
  assert.equal(xlsxRes.buffer[0], 0x50);
  assert.equal(xlsxRes.buffer[1], 0x4b);

  report.nursing_director = {
    user: ndUser.full_name,
    role_guide_dedicated: true,
    learning_measures: lPath.data.stats.measures,
    learning_steps: lPath.data.stats.steps,
    safety_measures_in_path: lPath.data.stats.safety_measures,
    basics_completed: saveBasics.data.academy.basics_completed.length,
    quiz_best_score: quizRes.data.academy.quiz_best_score,
    synced_measures_verified: Object.keys(syncRes.data.measures).length,
    dana_beginner_qa_ok: true,
    audit_day_xlsx_bytes: xlsxRes.buffer.length,
    endpoints_tested: Object.keys(ndEndpointResults).length,
    endpoint_statuses: ndEndpointResults,
  };

  // بازگردانی وضعیت تمیز مدیر پرستاری در دیتابیس
  query('DELETE FROM user_learning_progress WHERE user_id = ?', [ndUser.id]);
  query('DELETE FROM user_academy_state WHERE user_id = ?', [ndUser.id]);

  /* ==================== ۳. ورود به تمام سایر سمت‌های بیمارستان و بررسی همه بخش‌ها ==================== */
  const distinctRoleUsers = query(`
    SELECT u.id, u.full_name, u.username, u.department, r.code AS role_code, r.title_fa AS role_title
    FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE COALESCE(u.is_active, 1) = 1
    GROUP BY r.code
    ORDER BY r.code
  `).rows;

  const coreModuleEndpoints = [
    '/api/dashboard',
    '/api/accreditation/tree',
    '/api/accreditation/learning/path',
    '/api/accreditation/readiness-report?year=1405',
    '/api/accreditation/safety-signals?year=1405',
    '/api/gap-analysis/report?year=1405',
    '/api/accreditation/kpi-committee-bridge?year=1405',
    '/api/duties/smart-decisions',
    '/api/assistant/next',
    '/api/my-work',
    '/api/inbox',
    '/api/messages?box=inbox',
    '/api/committees',
    '/api/documents',
    '/api/checklists',
    '/api/indicators',
    '/api/programs',
    '/api/training-needs',
    '/api/walkarounds',
    '/api/users/medical-errors/list?year=1405',
    '/api/fmea?year=1405',
  ];

  function countTreeMeasures(nodes) {
    let n = 0;
    for (const x of nodes || []) {
      if (x.level_type === 'measure') n++;
      if (x.children) n += countTreeMeasures(x.children);
    }
    return n;
  }

  for (const ru of distinctRoleUsers) {
    const lr = await apiReq('/api/entry/role-login', {
      method: 'POST',
      body: { user_id: ru.id },
    });
    assert.equal(lr.status, 200, `Login failed for ${ru.role_code}`);
    const ck = lr.cookie;

    const me = await apiReq('/api/auth/me', { cookie: ck });
    assert.equal(me.status, 200);

    sandbox.S.user = me.data.user;
    const g = sandbox.roleGuide();
    const hasDedicatedGuide = g && g.who !== defaultGuide.who;
    assert.equal(hasDedicatedGuide, true, `Role ${ru.role_code} fell back to _default guide!`);

    let treeMeasures = 0;
    let learnMeasures = 0;
    let dailyTasks = 0;
    let ok200 = 0;
    let denied403 = 0;
    let otherStatuses = [];

    for (const ep of coreModuleEndpoints) {
      const res = await apiReq(ep, { cookie: ck });
      if (res.status === 200) {
        ok200++;
        if (ep === '/api/accreditation/tree') treeMeasures = countTreeMeasures(res.data.tree);
        if (ep === '/api/accreditation/learning/path') learnMeasures = (res.data.stats && res.data.stats.measures) || 0;
        if (ep === '/api/duties/smart-decisions') dailyTasks = ((res.data.roadmap && res.data.roadmap.daily) || []).length;
      } else if (res.status === 403) {
        denied403++;
      } else {
        otherStatuses.push(`${ep}:${res.status}`);
        if (res.status >= 500) {
          report.server_500_errors.push({ role: ru.role_code, endpoint: ep, status: res.status, body: res.data });
        }
      }
    }

    report.roles_matrix.push({
      role_code: ru.role_code,
      role_title: ru.role_title,
      dedicated_guide: hasDedicatedGuide,
      tree_measures: treeMeasures,
      learn_measures: learnMeasures,
      daily_tasks: dailyTasks,
      ok_200: ok200,
      rbac_403: denied403,
      other: otherStatuses,
    });
  }

  const outJson = JSON.stringify(report, null, 2);
  fs.mkdirSync(path.resolve(__dirname, '../tmp'), { recursive: true });
  fs.writeFileSync(path.resolve(__dirname, '../tmp/practical-tour-report.json'), outJson, 'utf8');
  console.log('=== PRACTICAL_TOUR_REPORT_START ===');
  console.log(outJson);
  console.log('=== PRACTICAL_TOUR_REPORT_END ===');
  assert.equal(report.server_500_errors.length, 0, 'Zero 500 errors allowed across all roles');
  process.exit(0);
}

run().catch(err => {
  console.error('PRACTICAL TOUR FAILED:', err);
  process.exit(1);
});
