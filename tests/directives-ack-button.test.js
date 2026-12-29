'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const VIEW_PATH = path.join(ROOT, 'public/js/views/collaboration/directives-view.js');

function createSandbox(payload) {
  let boundOpenButtons = [];
  let modalEl = null;
  const apiPosts = [];
  const toasts = [];

  const contentEl = {
    innerHTML: '',
    querySelectorAll(sel) {
      if (sel === '[data-open]') {
        const out = [];
        const re = /<button\b([^>]*\bdata-open="([^"]+)"[^>]*)>([\s\S]*?)<\/button>/g;
        let m;
        while ((m = re.exec(contentEl.innerHTML)) !== null) {
          const id = m[2];
          out.push({
            tagName: 'BUTTON',
            attrs: m[1],
            textContent: m[3].trim(),
            getAttribute: (k) => (k === 'data-open' ? id : null),
            onclick: null,
          });
        }
        boundOpenButtons = out;
        return out;
      }
      return [];
    },
  };

  const dom = {
    content: contentEl,
    ptitle: { textContent: '' },
  };

  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', onclick: null, style: {}, addEventListener: () => {} }),
    window: {},
    S: { user: { permissions: [] } },
    fa: (n) => String(n),
    esc: (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;'),
    ic: () => '',
    faDateISO: (s) => s || '',
    faDateTime: (s) => s || '',
    toast: (msg, isErr) => { toasts.push({ msg, isErr: !!isErr }); },
    document: {
      createElement: () => ({ id: '', style: {}, innerHTML: '', addEventListener: () => {}, remove: () => {} }),
      body: { appendChild: (el) => { modalEl = el; } },
      addEventListener: () => {},
      removeEventListener: () => {},
      getElementById: (id) => (id === 'dirModalBack' ? modalEl : null),
      querySelectorAll: () => [],
    },
    API: {
      get: async (url) => {
        if (url === '/directives') return payload;
        return {};
      },
      post: async (url, body) => {
        apiPosts.push({ url, body });
        return { ok: true };
      },
    },
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(VIEW_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'directives-view.js' });

  return {
    ctx,
    dom,
    apiPosts,
    toasts,
    getBoundOpenButtons: () => boundOpenButtons,
    getModal: () => modalEl,
  };
}

test('renderDirectives renders every «متوجه شدم» action as a real keyboard-accessible <button> with Persian label instead of plain text', async () => {
  const payload = {
    received: [
      {
        id: 'dir-ack-1',
        category: 'directive',
        priority: 'normal',
        title: 'بازبینی چک‌لیست ایمنی پیش از هر شیفت',
        body: 'لطفاً پیش از آغاز شیفت بررسی شود.',
        sender_name: 'ریاست بیمارستان',
        created_at: '2026-12-01T08:00:00Z',
        is_read: 1,
        acknowledged_at: '2026-12-01T09:00:00Z',
        ack_note: 'متوجه شدم',
      },
      {
        id: 'dir-ack-empty',
        category: 'announcement',
        priority: 'high',
        title: 'بخشنامه کنترل عفونت',
        body: 'متن بخشنامه',
        sender_name: 'مترون',
        created_at: '2026-12-02T08:00:00Z',
        is_read: 1,
        acknowledged_at: '2026-12-02T09:00:00Z',
        ack_note: '',
      },
      {
        id: 'dir-pending-1',
        category: 'memo',
        priority: 'urgent',
        title: 'ابلاغیه جدید ایمنی بیمار',
        body: 'متن ابلاغیه جدید',
        sender_name: 'مدیر کیفیت',
        created_at: '2026-12-03T08:00:00Z',
        is_read: 0,
        acknowledged_at: null,
        ack_note: null,
      },
    ],
    sent: [],
    unread: 1,
    roles: [],
    forms: [],
  };

  const { ctx, dom, apiPosts, getBoundOpenButtons, getModal } = createSandbox(payload);
  vm.runInContext('renderDirectives();', ctx);
  await new Promise((r) => setImmediate(r));

  const html = dom.content.innerHTML;

  // No plain-text <span class="sub">متوجه شدم</span> anywhere in received table
  assert.ok(
    !html.includes('<span class="sub">متوجه شدم</span>'),
    'Received directives table must not render plain-text <span class="sub">متوجه شدم</span>'
  );

  const buttons = getBoundOpenButtons();
  assert.equal(buttons.length, 3, 'All 3 received directive rows must render real <button data-open> controls');

  const ackBtnRow = buttons.find((b) => b.getAttribute('data-open') === 'dir-ack-1');
  assert.ok(ackBtnRow, 'Acknowledged directive must have a real <button data-open="dir-ack-1">');
  assert.equal(ackBtnRow.tagName, 'BUTTON');
  assert.match(ackBtnRow.attrs, /\btype="button"/, 'Button must declare type="button" for safe keyboard activation');
  assert.equal(ackBtnRow.textContent, 'متوجه شدم', 'Acknowledged button must preserve Persian label «متوجه شدم»');
  assert.equal(typeof ackBtnRow.onclick, 'function', 'Acknowledged button must wire the existing openDirective handler');

  const fallbackBtnRow = buttons.find((b) => b.getAttribute('data-open') === 'dir-ack-empty');
  assert.ok(fallbackBtnRow, 'Acknowledged directive with empty ack_note must still render a real <button>');
  assert.match(fallbackBtnRow.textContent, /[\u0600-\u06FF]/, 'Fallback label must be Persian');
  assert.equal(fallbackBtnRow.textContent, 'مشاهده ابلاغیه');

  const pendingBtnRow = buttons.find((b) => b.getAttribute('data-open') === 'dir-pending-1');
  assert.ok(pendingBtnRow, 'Unacknowledged directive must preserve <button data-open="dir-pending-1">');
  assert.equal(pendingBtnRow.textContent, 'مشاهده و جوابیه');

  // Activating acknowledged «متوجه شدم» button opens the modal without mutating read/ack state
  await ackBtnRow.onclick();
  assert.ok(getModal(), 'Clicking «متوجه شدم» button must open the directive modal');
  assert.ok(getModal().innerHTML.includes('بازبینی چک‌لیست ایمنی پیش از هر شیفت'));
  assert.equal(apiPosts.length, 0, 'Opening an already-acknowledged directive must not POST /read or /ack');

  // Activating unacknowledged button preserves existing read + ack flow verbatim
  await pendingBtnRow.onclick();
  assert.equal(apiPosts.length, 1);
  assert.equal(apiPosts[0].url, '/directives/dir-pending-1/read');
  assert.equal(typeof dom.ackBtn.onclick, 'function');
  await dom.ackBtn.onclick();
  assert.equal(apiPosts.length, 2);
  assert.equal(apiPosts[1].url, '/directives/dir-pending-1/ack');
  assert.equal(apiPosts[1].body.note, 'متوجه شدم');
  assert.deepEqual(Object.keys(apiPosts[1].body), ['note']);
});

test('directives-view.js source no longer uses plain <span class="sub"> for received ack_note', () => {
  const src = fs.readFileSync(VIEW_PATH, 'utf8');
  assert.ok(
    !src.includes('<span class="sub">${esc(d.ack_note)}</span>'),
    'directives-view.js must not render received ack_note as plain <span class="sub">'
  );
  assert.ok(
    src.includes('<button type="button" class="btn btn-o btn-sm" data-open="${esc(d.id)}"'),
    'directives-view.js must render received action controls as real <button type="button">'
  );
});
