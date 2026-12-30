'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const Database = require('better-sqlite3');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const ROOT = path.resolve(__dirname, '..');
const KARTABL_PATH = path.join(ROOT, 'public/js/views/collaboration/reports-kartabl.js');

// ==================== Isolated Temp SQLite DB ====================
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-knowledge-author-rbac-test-'));
const tmpDbDir = path.join(tmpRoot, 'database');
fs.mkdirSync(tmpDbDir, { recursive: true });

process.env.DB_DIR = tmpDbDir;

const tmpDbFile = path.join(tmpDbDir, 'hospital.db');
const seedDb = new Database(tmpDbFile);
seedDb.exec(`
  CREATE TABLE hospitals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT,
    is_active INTEGER DEFAULT 1
  );
  CREATE TABLE roles (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    title_fa TEXT NOT NULL,
    permissions TEXT DEFAULT '[]'
  );
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    hospital_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    full_name TEXT NOT NULL,
    username TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    department TEXT,
    gender TEXT,
    title_prefix TEXT,
    avatar_file TEXT,
    bio TEXT,
    contact_method TEXT,
    updated_at TEXT
  );
  CREATE TABLE assistant_knowledge (
    id TEXT PRIMARY KEY,
    hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'manual',
    status TEXT NOT NULL DEFAULT 'confirmed',
    created_by TEXT REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE audit_log (
    id TEXT PRIMARY KEY,
    hospital_id TEXT,
    user_id TEXT,
    action TEXT NOT NULL,
    target_table TEXT,
    target_id TEXT,
    details TEXT,
    ip_address TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

seedDb.prepare(`INSERT INTO hospitals (id, name, code, is_active) VALUES (?, ?, ?, 1)`)
  .run('hosp-kn-1', 'بیمارستان تست پایگاه دانش', 'TEST-KN');

seedDb.prepare(`INSERT INTO roles (id, code, title_fa, permissions) VALUES (?, ?, ?, ?)`)
  .run('role-qm', 'quality_control_manager', 'مدیر بهبود کیفیت', JSON.stringify(['manage_documents', 'view_documents']));
seedDb.prepare(`INSERT INTO roles (id, code, title_fa, permissions) VALUES (?, ?, ?, ?)`)
  .run('role-nurse', 'staff_nurse', 'پرستار بخش', JSON.stringify(['view_documents']));

seedDb.prepare(`INSERT INTO users (id, hospital_id, role_id, full_name, username, is_active) VALUES (?, ?, ?, ?, ?, 1)`)
  .run('user-qm', 'hosp-kn-1', 'role-qm', 'خانم مدیر بهبود کیفیت', 'qm_test');
seedDb.prepare(`INSERT INTO users (id, hospital_id, role_id, full_name, username, is_active) VALUES (?, ?, ?, ?, ?, 1)`)
  .run('user-blank', 'hosp-kn-1', 'role-qm', '   ', 'qm_blank');
seedDb.prepare(`INSERT INTO users (id, hospital_id, role_id, full_name, username, is_active) VALUES (?, ?, ?, ?, ?, 1)`)
  .run('user-nurse', 'hosp-kn-1', 'role-nurse', 'پرستار تست', 'nurse_test');

seedDb.prepare(`
  INSERT INTO assistant_knowledge (id, hospital_id, title, content, source_type, status, created_by, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`).run('kn-seeded-1', 'hosp-kn-1', 'مورد پایه تست', 'متن بسته دانش اولیه سامانه برای تست.', 'manual', 'confirmed', null, '2026-10-16 10:44:43');

seedDb.prepare(`
  INSERT INTO assistant_knowledge (id, hospital_id, title, content, source_type, status, created_by, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`).run('kn-authored-1', 'hosp-kn-1', 'مورد ثبت‌شده توسط کاربر تست', 'متن پیشنهادی ثبت‌شده توسط مدیر بهبود کیفیت برای تست.', 'ai_answer', 'draft', 'user-qm', '2026-12-29 09:30:00');

seedDb.prepare(`
  INSERT INTO assistant_knowledge (id, hospital_id, title, content, source_type, status, created_by, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`).run('kn-role-fallback-1', 'hosp-kn-1', 'مورد با نام خالی کاربر تست', 'متن تست بازگشت به عنوان سمت.', 'upload', 'confirmed', 'user-blank', '2026-12-29 10:00:00');

seedDb.close();

const paths = require('../src/config/paths');
const config = require('../src/config/app');
const dbSqlite = require('../src/config/database-sqlite');
const assistantLegacyRoutes = require('../src/modules/core/assistant-legacy.routes');

function signToken(userId, hospitalId) {
  return jwt.sign({ id: userId, userId, hospitalId, hospital_id: hospitalId }, config.jwt.secret, { expiresIn: '1h' });
}

function httpRequest(port, method, urlPath, token) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: 'localhost',
      port,
      path: urlPath,
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(body); } catch (_) { /* ignore */ }
        resolve({ status: res.statusCode, json, body });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function createKnowledgeFrontendSandbox({ permissions = [], items = [], counts = {} }) {
  const dom = {};
  const makeEl = (id) => ({ id, innerHTML: '', textContent: '', value: '' });
  const getEl = (id) => dom[id] || (dom[id] = makeEl(id));
  const sandbox = {
    window: {},
    $: getEl,
    document: {
      getElementById: (id) => dom[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    S: {
      user: {
        id: 'user-qm',
        role_code: permissions.includes('manage_documents') ? 'quality_control_manager' : 'staff_nurse',
        permissions,
      },
    },
    canManageDocs: () => permissions.includes('manage_documents'),
    esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    fa: (n) => String(n),
    faDateTime: (s) => `تست-زمان(${String(s || '')})`,
    toast: () => {},
    BTN: { confirmDanger: async () => true },
    API: {
      knowledgeList: () => Promise.resolve({ items, counts }),
      knowledgeApprove: async () => ({ status: 'confirmed' }),
      knowledgeReject: async () => ({ status: 'rejected' }),
      knowledgeDelete: async () => ({ status: 'deleted' }),
    },
  };
  vm.createContext(sandbox);
  const src = fs.readFileSync(KARTABL_PATH, 'utf8');
  vm.runInContext(src, sandbox, { filename: 'reports-kartabl.js' });
  return { sandbox, dom };
}

describe('Dana Knowledge Base author display and manage_documents RBAC lock', () => {
  let server;
  let port;
  const qmToken = signToken('user-qm', 'hosp-kn-1');
  const nurseToken = signToken('user-nurse', 'hosp-kn-1');

  before(async () => {
    assert.ok(paths.dbPath.startsWith(tmpDbDir), 'Test MUST run on isolated temporary SQLite DB');
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use('/api', assistantLegacyRoutes);
    await new Promise((resolve) => {
      server = app.listen(0, 'localhost', () => {
        port = server.address().port;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    try { dbSqlite.db.close(); } catch (_) { /* ignore */ }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('returns honest author_label for legacy NULL-author seeded rows and real names for authored rows', async () => {
    const res = await httpRequest(port, 'GET', '/api/assistant/knowledge', qmToken);
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.json.items));
    assert.equal(res.json.counts.confirmed, 2);
    assert.equal(res.json.counts.draft, 1);

    const seeded = res.json.items.find((i) => i.id === 'kn-seeded-1');
    assert.ok(seeded);
    assert.equal(seeded.created_by, null);
    assert.equal(seeded.created_by_name, null);
    assert.equal(seeded.source_type, 'manual');
    assert.equal(seeded.author_recorded, false);
    assert.equal(seeded.author_label, 'بسته دانش اولیه سامانه (نویسنده ثبت نشده)');
    assert.notEqual(seeded.author_label, '—');

    const authored = res.json.items.find((i) => i.id === 'kn-authored-1');
    assert.ok(authored);
    assert.equal(authored.created_by, 'user-qm');
    assert.equal(authored.created_by_name, 'خانم مدیر بهبود کیفیت');
    assert.equal(authored.author_recorded, true);
    assert.equal(authored.author_label, 'خانم مدیر بهبود کیفیت');

    const blankFallback = res.json.items.find((i) => i.id === 'kn-role-fallback-1');
    assert.ok(blankFallback);
    assert.equal(blankFallback.created_by_name, 'مدیر بهبود کیفیت');
    assert.equal(blankFallback.author_recorded, true);
    assert.equal(blankFallback.author_label, 'مدیر بهبود کیفیت');
  });

  it('enforces manage_documents on server: denies staff_nurse (403) and allows quality_control_manager approve/reject/delete', async () => {
    const nurseList = await httpRequest(port, 'GET', '/api/assistant/knowledge', nurseToken);
    assert.equal(nurseList.status, 403);

    const nurseApprove = await httpRequest(port, 'POST', '/api/assistant/knowledge/kn-authored-1/approve', nurseToken);
    assert.equal(nurseApprove.status, 403);

    const nurseReject = await httpRequest(port, 'POST', '/api/assistant/knowledge/kn-seeded-1/reject', nurseToken);
    assert.equal(nurseReject.status, 403);

    const nurseDelete = await httpRequest(port, 'DELETE', '/api/assistant/knowledge/kn-seeded-1', nurseToken);
    assert.equal(nurseDelete.status, 403);

    // Authorized quality_control_manager can approve, reject, and delete
    const approveRes = await httpRequest(port, 'POST', '/api/assistant/knowledge/kn-authored-1/approve', qmToken);
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.status, 'confirmed');

    const rejectRes = await httpRequest(port, 'POST', '/api/assistant/knowledge/kn-authored-1/reject', qmToken);
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.json.status, 'rejected');

    const deleteRes = await httpRequest(port, 'DELETE', '/api/assistant/knowledge/kn-authored-1', qmToken);
    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.json.status, 'deleted');
  });

  it('renders honest Persian author labels (never bare dash) and enforces action buttons by manage_documents in UI', async () => {
    const items = [
      {
        id: 'kn-seeded-1',
        title: 'مورد پایه تست',
        content: 'متن تست',
        source_type: 'manual',
        status: 'confirmed',
        created_by: null,
        created_by_name: null,
        author_label: 'بسته دانش اولیه سامانه (نویسنده ثبت نشده)',
        created_at: '2026-10-16 10:44:43',
      },
      {
        id: 'kn-authored-2',
        title: 'مورد کاربری تست',
        content: 'متن تست دوم',
        source_type: 'ai_answer',
        status: 'confirmed',
        created_by: 'user-qm',
        created_by_name: 'خانم مدیر بهبود کیفیت',
        author_label: 'خانم مدیر بهبود کیفیت',
        created_at: '2026-12-29 09:30:00',
      },
    ];

    const qmView = createKnowledgeFrontendSandbox({ permissions: ['manage_documents', 'view_documents'], items, counts: { confirmed: 2 } });
    qmView.sandbox.renderKnowledge();
    await new Promise((r) => setImmediate(r));

    const qmHtml = qmView.dom.content.innerHTML;
    assert.ok(qmHtml.includes('بسته دانش اولیه سامانه (نویسنده ثبت نشده)'), 'Legacy NULL-author item must show honest label');
    assert.ok(qmHtml.includes('خانم مدیر بهبود کیفیت'), 'Authored item must show author name');
    assert.ok(!qmHtml.includes('>— ·'), 'UI must not render bare dash as author');
    assert.ok(qmHtml.includes("knDecide('kn-seeded-1','reject')"), 'quality_control_manager with manage_documents must see reject button on confirmed item');
    assert.ok(qmHtml.includes("knDecide('kn-seeded-1','delete')"), 'quality_control_manager with manage_documents must see delete button');

    const nurseView = createKnowledgeFrontendSandbox({ permissions: ['view_documents'], items, counts: { confirmed: 2 } });
    nurseView.sandbox.renderKnowledge();
    await new Promise((r) => setImmediate(r));

    const nurseHtml = nurseView.dom.content.innerHTML;
    assert.ok(!nurseHtml.includes("knDecide('kn-seeded-1','reject')"), 'Role without manage_documents must not see reject button');
    assert.ok(!nurseHtml.includes("knDecide('kn-seeded-1','delete')"), 'Role without manage_documents must not see delete button');
  });
});
