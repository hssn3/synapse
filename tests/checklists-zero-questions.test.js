'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const BANK_PATH = path.join(ROOT, 'public/js/views/quality/checklists-bank.js');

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
    CL_STATUS_FA: { draft: 'پیش‌نویس', active: 'فعال', archived: 'بایگانی' },
    CL_STATUS_BDG: { draft: 'b2', active: 'b1', archived: 'b3' },
    CL_COMPLETION_FA: { per_department: 'به تفکیک بخش' },
    CL_CADENCE_SHORT: { monthly: 'ماهانه', ondemand: 'موردی' },
    CL_CADENCE_FA: { monthly: 'ماهانه', ondemand: 'موردی' },
    CL_TYPE_FA: { yes_no: 'بله/خیر', likert5: 'پنج‌درجه‌ای' },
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
    chkDueBadge: () => '',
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
          checklist: { id, title: 'نمونه', status: 'draft', cadence: 'ondemand' },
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
    CHK.current = { id: 'chk-empty-1', checklist_code: 'CHK-LM-01', title: 'چک‌لیست نمونه', status: 'draft', cadence: 'ondemand' };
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
