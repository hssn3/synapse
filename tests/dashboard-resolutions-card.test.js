'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const VIEW_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-divisions.js');

function createDashSandbox(apiResponder) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-dash-res-'));
  const tmpView = path.join(tmpDir, 'dashboard-divisions.js');
  fs.copyFileSync(VIEW_PATH, tmpView);

  const dom = {};
  const getEl = (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', className: '', style: {} });
  const navCalls = [];
  let apiCalls = 0;

  const sandbox = {
    $: getEl,
    window: {},
    S: {
      user: { id: 'u-qm', role_code: 'quality_manager', hospital_id: 'h-1', permissions: [] },
      year: 1405,
    },
    ROLE_FA: {},
    fa: (n) => String(n),
    esc: (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;'),
    fixText: (s) => String(s || ''),
    ic: () => '',
    help: () => '',
    getUserDashboardTitle: () => 'میزکار مدیر بهبود کیفیت',
    myAxes: () => [{ ax: { code: 'A1', title: 'محور نمونه', measures: [] } }],
    calc: () => ({ f: 5, p: 2, n: 1, u: 0, na: 0, total: 8, all: 8, pct: 63, wpct: 70, sfF: 2, sfT: 3 }),
    roleScope: () => '*',
    statusOf: () => 'full_compliant',
    canonicalRoleCode: (r) => r || '',
    dashMoreOpen: () => false,
    loadPeriodBanner: () => {},
    loadGen6ExecutivePanel: () => {},
    go: (page) => { navCalls.push(page); },
    API: {
      get: async (url) => {
        apiCalls += 1;
        return apiResponder(url, apiCalls);
      },
      isAbortError: (e) => !!(e && (e.isAbort || e.name === 'AbortError')),
    },
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(tmpView, 'utf8'), ctx, { filename: 'dashboard-divisions.js' });

  return {
    ctx,
    dom,
    navCalls,
    getApiCalls: () => apiCalls,
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}

test('resolutions KPI card routes to committees (not walkarounds) and caches across dashboard returns', async () => {
  const env = createDashSandbox(async (url, callNum) => {
    assert.equal(url, '/dashboard');
    if (callNum === 1) {
      return { active_resolutions: 10, total_resolutions: 10, tasks: { assigned: 0, in_progress: 0, completed: 0, overdue: 0 } };
    }
    return { active_resolutions: 3, total_resolutions: 5, tasks: { assigned: 1, in_progress: 2, completed: 2, overdue: 1 } };
  });

  try {
    vm.runInContext('renderDash();', env.ctx);
    const firstHtml = env.dom.content.innerHTML;
    assert.ok(firstHtml.includes('مصوبات و پیگیری‌ها'), 'Resolutions card title should render');
    assert.ok(firstHtml.includes("onclick=\"go('committees')\""), 'Resolutions card must navigate to committees');
    assert.ok(!firstHtml.includes("go('walkarounds')"), 'Resolutions card must not navigate to walkarounds');
    assert.ok(firstHtml.includes("onkeydown=") && firstHtml.includes("go('committees')"), 'Resolutions card should support keyboard activation');

    await new Promise((r) => setImmediate(r));
    assert.equal(env.getApiCalls(), 1);
    assert.ok(env.dom.kpiActiveResolutions.innerHTML.includes('10'));
    assert.ok(env.dom.kpiActiveResolutions.innerHTML.includes('مصوبه فعال'));
    assert.equal(env.dom.kpiResBadge.textContent, '✓ در گردش');
    assert.equal(env.dom.kpiResSub.textContent, 'از مجموع 10 مصوبه');

    // Return to dashboard for same user/hospital/year: must render cached values immediately without «در حال استعلام»
    vm.runInContext('renderDash();', env.ctx);
    const secondHtml = env.dom.content.innerHTML;
    assert.ok(!secondHtml.includes('در حال استعلام'), 'Returning to dashboard must not revert to «در حال استعلام»');
    assert.ok(secondHtml.includes('مصوبه فعال') && secondHtml.includes('از مجموع 10 مصوبه'), 'Cached resolution counts must render immediately');
    assert.ok(secondHtml.includes('✓ در گردش'), 'Cached status badge must render immediately');

    await new Promise((r) => setImmediate(r));
    assert.equal(env.getApiCalls(), 1, 'Fresh cache should avoid redundant /dashboard fetch on return');

    // Switching role/user must invalidate cache and fetch fresh data
    env.ctx.S.user = { id: 'u-admin', role_code: 'admin', hospital_id: 'h-1', permissions: [] };
    vm.runInContext('renderDash();', env.ctx);
    await new Promise((r) => setImmediate(r));
    assert.equal(env.getApiCalls(), 2, 'Different user must fetch fresh dashboard resolution stats');
    assert.ok(env.dom.kpiActiveResolutions.innerHTML.includes('3'));
    assert.equal(env.dom.kpiResBadge.textContent, '! 1 سررسیدشده');
    assert.equal(env.dom.kpiResSub.textContent, 'از مجموع 5 مصوبه');
  } finally {
    env.cleanup();
  }
});

test('resolutions KPI card does not remain stuck on «در حال استعلام» when cold fetch fails', async () => {
  const env = createDashSandbox(async () => {
    throw new Error('network error');
  });

  try {
    vm.runInContext('renderDash();', env.ctx);
    await new Promise((r) => setImmediate(r));
    assert.ok(env.dom.kpiActiveResolutions.innerHTML.includes('0'));
    assert.notEqual(env.dom.kpiResBadge.textContent, 'در حال استعلام');
    assert.equal(env.dom.kpiResBadge.textContent, 'نامشخص');
  } finally {
    env.cleanup();
  }
});
