'use strict';

/**
 * Regression test: Kartabl ("کار من") section badges must display an explicit unit
 * and match the true sum of pending items from the same kartabl source (never an
 * unlabeled group count that contradicts the items inside the section).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const DASH_ANALYTICS_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-analytics.js');
const CSS_PATH = path.join(ROOT, 'public/css/app.css');
const { myWork, itemPendingCount, summarizeBucket } = require('../src/services/my-work');
const { query } = require('../src/config/database-sqlite');

function toFa(v) {
  return String(v == null ? '' : v).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
}

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadDashboardAnalyticsSandbox() {
  const sandbox = {
    window: {},
    location: { hash: '' },
    navigator: {},
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
    },
    $: () => null,
    S: { user: { id: 'u-test', role_code: 'admin' } },
    API: {},
    GAnim: { staggerIn: () => {} },
    fa: toFa,
    esc: escHtml,
    ic: () => '',
    go: () => {},
    toast: () => {},
    console,
  };
  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(DASH_ANALYTICS_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'dashboard-analytics.js' });
  return ctx;
}

test('summarizeBucket and itemPendingCount compute exact group_count and item_count without drift', () => {
  const sampleItems = [
    { key: 'committee_actions_overdue', kind: 'signal', count: 3, pending_count: 3 },
    { key: 'measure_ca_overdue', kind: 'signal', count: 13, pending_count: 13 },
    { key: 'assets_maint_overdue', kind: 'signal', count: 10, pending_count: 10 },
    { key: 'error_triage_pending', kind: 'signal', count: 59, pending_count: 59 },
    { key: 'daily_duty_sample', kind: 'duty', count: null, pending_count: 1 },
  ];
  const s = summarizeBucket(sampleItems);
  assert.equal(s.group_count, 5);
  assert.equal(s.item_count, 86);
  assert.equal(itemPendingCount({ kind: 'duty', count: null }), 1);
  assert.equal(itemPendingCount({ kind: 'signal', count: 7 }), 7);
});

test('myWork() live read-only output satisfies summary === bucket items invariant', () => {
  const row = query(
    `SELECT u.id, u.hospital_id, r.code AS role_code, r.permissions
       FROM users u JOIN roles r ON u.role_id = r.id
      WHERE r.code = 'admin' LIMIT 1`
  ).rows[0];
  assert.ok(row, 'Admin role row must exist in DB');

  let perms = [];
  try { perms = JSON.parse(row.permissions || '[]'); } catch (_) { perms = []; }
  const res = myWork({
    hospitalId: row.hospital_id,
    userId: row.id,
    roleCode: row.role_code,
    perms,
  });

  assert.ok(res.summary && res.summary.today && res.summary.week && res.summary.month, 'myWork must expose summary for today/week/month');

  for (const k of ['today', 'week', 'month']) {
    const list = res[k] || [];
    const expectedSum = list.reduce((acc, it) => acc + itemPendingCount(it), 0);
    assert.equal(res.summary[k].group_count, list.length, `${k} group_count must equal ${k}.length`);
    assert.equal(res.summary[k].item_count, expectedSum, `${k} item_count must equal sum of pending items`);
  }

  assert.equal(
    res.total_items,
    res.summary.today.item_count + res.summary.week.item_count + res.summary.month.item_count,
    'total_items must equal sum of bucket item_counts'
  );

  if (res.today.length > 0) {
    assert.ok(
      res.summary.today.item_count >= res.summary.today.group_count,
      'today item_count must be >= today group_count'
    );
  }
});

test('renderMyWorkSectionHtml renders true item_count with explicit Persian unit and group count', () => {
  const ctx = loadDashboardAnalyticsSandbox();

  // Synthetic 12-group payload summing to 112 pending items (mirrors the reported ambiguity)
  const twelveGroups = [
    { key: 'g1', kind: 'signal', count: 59, pending_count: 59, title: '{n} خطای در انتظار بررسی', why: 'تست', page: 'errors' },
    { key: 'g2', kind: 'signal', count: 13, pending_count: 13, title: '{n} اقدام اصلاحی', why: 'تست', page: 'measures' },
    { key: 'g3', kind: 'signal', count: 10, pending_count: 10, title: '{n} نگهداشت دوره‌ای', why: 'تست', page: 'assets' },
    { key: 'g4', kind: 'signal', count: 12, pending_count: 12, title: '{n} یادآور سررسیدشده', why: 'تست', page: 'inbox' },
    { key: 'g5', kind: 'signal', count: 4, pending_count: 4, title: '{n} کیسه خون منقضی', why: 'تست', page: 'blood' },
    { key: 'g6', kind: 'signal', count: 3, pending_count: 3, title: '{n} مصوبه کمیته', why: 'تست', page: 'committees' },
    { key: 'g7', kind: 'signal', count: 2, pending_count: 2, title: '{n} عارضه تزریق خون', why: 'تست', page: 'blood' },
    { key: 'g8', kind: 'signal', count: 2, pending_count: 2, title: '{n} پرونده تعارض منافع', why: 'تست', page: 'patientfocus' },
    { key: 'g9', kind: 'signal', count: 3, pending_count: 3, title: '{n} نمونه ردشده', why: 'تست', page: 'lab' },
    { key: 'g10', kind: 'signal', count: 2, pending_count: 2, title: '{n} دستگاه بدون تأییدیه', why: 'تست', page: 'imaging' },
    { key: 'g11', kind: 'signal', count: 1, pending_count: 1, title: '{n} معاینه شغلی', why: 'تست', page: 'occhealth' },
    { key: 'g12', kind: 'duty', count: null, pending_count: 1, title: 'وظیفه روزانه تست', why: 'تست', page: 'dash' },
  ];

  const html = vm.runInContext(
    `renderMyWorkSectionHtml(
      { k: 'today', t: 'امروز', hint: 'کارهایی که سررسیدشان گذشته یا همین حالا باز است' },
      ${JSON.stringify(twelveGroups)},
      { group_count: 12, item_count: 112 }
    )`,
    ctx
  );

  assert.ok(html.includes('>۱۱۲ مورد</span>'), 'Primary badge must show true sum 112 with explicit unit «مورد»');
  assert.ok(html.includes('>۱۲ گروه کاری</span>'), 'Secondary pill must clearly label the 12 work groups');
  assert.ok(
    html.includes('title="۱۱۲ مورد در انتظار امروز در ۱۲ گروه کاری"'),
    'Badge tooltip must explicitly state both item count and group count in Persian'
  );
  assert.ok(
    html.includes('aria-label="۱۱۲ مورد در انتظار امروز در ۱۲ گروه کاری"'),
    'Badge aria-label must match tooltip for accessibility'
  );
  assert.ok(!html.includes('<span class="mw-n">۱۲</span>'), 'Must never render an unlabeled bare group count badge');

  // Fallback check: without serverSummary, client computes the exact same totals from items
  const fallbackHtml = vm.runInContext(
    `renderMyWorkSectionHtml(
      { k: 'today', t: 'امروز', hint: 'تست' },
      ${JSON.stringify(twelveGroups)},
      null
    )`,
    ctx
  );
  assert.ok(fallbackHtml.includes('>۱۱۲ مورد</span>'), 'Fallback calculation without serverSummary must still yield ۱۱۲ مورد');
  assert.ok(fallbackHtml.includes('>۱۲ گروه کاری</span>'), 'Fallback calculation without serverSummary must still yield ۱۲ گروه کاری');
});

test('CSS defines .mw-g style alongside .mw-n for clean badge/group-pill layout', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');
  assert.ok(css.includes('.mw-n{'), 'CSS must define .mw-n');
  assert.ok(css.includes('.mw-g{'), 'CSS must define .mw-g');
});
