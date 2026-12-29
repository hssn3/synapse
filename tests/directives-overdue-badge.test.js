'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const VIEW_PATH = path.join(ROOT, 'public/js/views/collaboration/directives-view.js');

function runDirectivesRender(payload, todayJalaliValue) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-dir-overdue-'));
  try {
    const tmpView = path.join(tmpDir, 'directives-view.js');
    fs.copyFileSync(VIEW_PATH, tmpView);

    const dom = {
      content: { innerHTML: '', querySelectorAll: () => [] },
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
      todayJalali: () => todayJalaliValue,
      parseStamp: (s) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
        return m ? { jy: 1405, jm: 10, jd: 9 } : null;
      },
      toast: () => {},
      document: {
        createElement: () => ({ id: '', style: {}, innerHTML: '', addEventListener: () => {}, remove: () => {} }),
        body: { appendChild: () => {} },
        addEventListener: () => {},
        removeEventListener: () => {},
        getElementById: () => null,
        querySelectorAll: () => [],
      },
      API: {
        get: async (url) => (url === '/directives' ? payload : {}),
        post: async () => ({ ok: true }),
      },
    };

    const ctx = vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(tmpView, 'utf8'), ctx, { filename: 'directives-view.js' });
    vm.runInContext('renderDirectives();', ctx);
    return new Promise((resolve) => setImmediate(() => resolve(dom.content.innerHTML)));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test('shows «سررسید گذشته» badge only for overdue directives without ack, never for future/today/acked', async () => {
  const today = { jy: 1405, jm: 10, jd: 9 };
  const payload = {
    received: [
      {
        id: 'overdue-unread',
        category: 'directive',
        priority: 'normal',
        title: 'ابلاغیه مهلت گذشته خوانده‌نشده',
        sender_name: 'ریاست',
        created_at: '2026-11-27',
        deadline: '1405/09/30',
        is_read: 0,
        acknowledged_at: null,
      },
      {
        id: 'overdue-read',
        category: 'announcement',
        priority: 'high',
        title: 'ابلاغیه مهلت گذشته خوانده‌شده بدون جوابیه',
        sender_name: 'مترون',
        created_at: '2026-11-27',
        deadline: '1405/10/05',
        is_read: 1,
        acknowledged_at: null,
      },
      {
        id: 'due-today',
        category: 'memo',
        priority: 'normal',
        title: 'ابلاغیه مهلت امروز',
        sender_name: 'کیفیت',
        created_at: '2026-11-27',
        deadline: '1405/10/09',
        is_read: 0,
        acknowledged_at: null,
      },
      {
        id: 'due-future',
        category: 'directive',
        priority: 'normal',
        title: 'ابلاغیه مهلت آینده',
        sender_name: 'کیفیت',
        created_at: '2026-11-27',
        deadline: '1405/10/20',
        is_read: 0,
        acknowledged_at: null,
      },
      {
        id: 'overdue-acked',
        category: 'directive',
        priority: 'normal',
        title: 'ابلاغیه مهلت گذشته با جوابیه ثبت‌شده',
        sender_name: 'ریاست',
        created_at: '2026-11-27',
        deadline: '1405/09/20',
        is_read: 1,
        acknowledged_at: '2026-12-15T08:00:00Z',
        ack_note: 'متوجه شدم',
      },
    ],
    sent: [],
    unread: 3,
    roles: [],
    forms: [],
  };

  const html = await runDirectivesRender(payload, today);
  const badgeMatches = html.match(/class="bdg dn dir-overdue-badge">سررسید گذشته<\/span>/g) || [];
  assert.equal(badgeMatches.length, 2, 'Exactly the 2 unacknowledged overdue directives should get the badge');

  const rowFor = (title) => {
    const idx = html.indexOf(title);
    assert.ok(idx !== -1, `Row for ${title} not found`);
    const trStart = html.lastIndexOf('<tr', idx);
    const trEnd = html.indexOf('</tr>', idx);
    return html.slice(trStart, trEnd);
  };

  assert.ok(rowFor('ابلاغیه مهلت گذشته خوانده‌نشده').includes('سررسید گذشته'));
  assert.ok(rowFor('ابلاغیه مهلت گذشته خوانده‌شده بدون جوابیه').includes('سررسید گذشته'));
  assert.ok(!rowFor('ابلاغیه مهلت امروز').includes('سررسید گذشته'));
  assert.ok(!rowFor('ابلاغیه مهلت آینده').includes('سررسید گذشته'));
  assert.ok(!rowFor('ابلاغیه مهلت گذشته با جوابیه ثبت‌شده').includes('سررسید گذشته'));
});
