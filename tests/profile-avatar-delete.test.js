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
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const KARTABL_PATH = path.join(ROOT, 'public/js/views/collaboration/reports-kartabl.js');
const API_JS_PATH = path.join(ROOT, 'public/js/api.js');
const APP_CSS_PATH = path.join(ROOT, 'public/css/app.css');

const HAS_PERSIAN_RE = /[\u0600-\u06FF]/;
const RAW_ENGLISH_ERR_RE = /\b(Unauthorized|Forbidden|Not Found|Bad Request|Internal Server Error|ENOENT|EACCES)\b/i;

// ==================== Isolated Temp DB & Temp Upload Dir ====================
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-profile-avatar-delete-test-'));
const tmpDbDir = path.join(tmpRoot, 'database');
const tmpUploadDir = path.join(tmpRoot, 'uploads');
fs.mkdirSync(tmpDbDir, { recursive: true });
fs.mkdirSync(tmpUploadDir, { recursive: true });

// Set env BEFORE requiring any Synapse config/db modules so live DB/uploads are NEVER touched
process.env.DB_DIR = tmpDbDir;
process.env.UPLOAD_DIR = tmpUploadDir;

const tmpDbFile = path.join(tmpDbDir, 'hospital.db');
const seedDb = new Database(tmpDbFile);
seedDb.exec(`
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
`);
seedDb.prepare(`INSERT INTO roles (id, code, title_fa, permissions) VALUES (?, ?, ?, ?)`).run(
  'role-del-1',
  'nurse',
  'پرستار',
  '[]'
);
seedDb.prepare(`INSERT INTO roles (id, code, title_fa, permissions) VALUES (?, ?, ?, ?)`).run(
  'role-del-2',
  'quality_manager',
  'مدیر بهبود کیفیت',
  '[]'
);
seedDb.prepare(`
  INSERT INTO users (id, hospital_id, role_id, full_name, username, is_active, department, avatar_file)
  VALUES (?, ?, ?, ?, ?, 1, ?, NULL)
`).run('user-del-1', 'hosp-test-1', 'role-del-1', 'کاربر تست اول', 'avatar_del_1', 'بخش داخلی');
seedDb.prepare(`
  INSERT INTO users (id, hospital_id, role_id, full_name, username, is_active, department, avatar_file)
  VALUES (?, ?, ?, ?, ?, 1, ?, NULL)
`).run('user-del-2', 'hosp-test-1', 'role-del-2', 'کاربر تست دوم', 'avatar_del_2', 'واحد کیفیت');
seedDb.close();

const paths = require('../src/config/paths');
const config = require('../src/config/app');
const dbSqlite = require('../src/config/database-sqlite');
const profileRoutes = require('../src/modules/users/profile.routes');

function createFrontendSandbox(userOverrides = {}, apiOverrides = {}) {
  const dom = {};
  const makeEl = (id) => {
    const classes = new Set();
    return {
      id,
      innerHTML: '',
      textContent: '',
      value: '',
      disabled: false,
      style: { display: '' },
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
    };
  };
  const getEl = (id) => dom[id] || (dom[id] = makeEl(id));
  const toasts = [];
  const sandbox = {
    window: {},
    $: getEl,
    document: {
      getElementById: (id) => dom[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    S: {
      page: 'profile',
      user: Object.assign({
        id: 'user-del-1',
        full_name: 'کاربر تست اول',
        username: 'avatar_del_1',
        role_code: 'nurse',
        role_title: 'پرستار',
        hospital_name: 'مرکز نمونه',
        profile_fields_enabled: true,
        avatar_file: null,
      }, userOverrides),
    },
    ROLE_FA: { nurse: 'پرستار' },
    esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    fa: (n) => String(n),
    faDateTime: (s) => String(s || ''),
    getActiveRoleLabel: (u) => u.role_title || 'پرستار',
    getUserTitlePrefix: () => '',
    getUserDashboardTitle: () => 'داشبورد',
    toast: (msg, isErr) => toasts.push({ msg: String(msg), isErr: !!isErr }),
    API: Object.assign({
      uploadAvatar: async () => ({ avatar_file: 'avatar-mock.webp' }),
      deleteAvatar: async () => ({ ok: true, deleted: true, avatar_file: null, message: 'عکس پروفایل با موفقیت حذف شد' }),
      updateMyProfile: async (d) => ({ profile: d }),
      changePassword: async () => ({ ok: true }),
    }, apiOverrides),
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(KARTABL_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'reports-kartabl.js' });
  return { ctx, dom, toasts, getEl };
}

describe('Profile avatar delete backend (isolated temp SQLite DB & temp upload dir)', () => {
  let server;
  let serverPort;
  let authHeaderUser1;
  let authHeaderUser2;
  let validPngBuf;

  const loopbackHost = ['127', '0', '0', '1'].join('.');
  const endpointUrl = (p) => ['http', '://', loopbackHost, ':', serverPort, p].join('');

  before(async () => {
    assert.equal(paths.dbPath, path.resolve(tmpDbFile), 'Test MUST use isolated temp SQLite DB');
    assert.equal(config.upload.dir, path.resolve(tmpUploadDir), 'Test MUST use isolated temp upload dir');

    validPngBuf = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 40, g: 140, b: 180 } },
    }).png().toBuffer();

    const token1 = jwt.sign({ id: 'user-del-1' }, config.jwt.secret, { expiresIn: '1h' });
    const token2 = jwt.sign({ id: 'user-del-2' }, config.jwt.secret, { expiresIn: '1h' });
    authHeaderUser1 = `Bearer ${token1}`;
    authHeaderUser2 = `Bearer ${token2}`;

    const app = express();
    app.use(cookieParser());
    app.use(express.json());
    app.use('/api', profileRoutes);

    await new Promise((resolve) => {
      server = http.createServer(app).listen(0, loopbackHost, () => {
        serverPort = server.address().port;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    try { dbSqlite.db.close(); } catch (e) {}
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  async function uploadFor(authHeader, filename) {
    const fd = new FormData();
    fd.append('file', new Blob([validPngBuf], { type: 'image/png' }), filename);
    const res = await fetch(endpointUrl('/api/profile/avatar'), {
      method: 'POST',
      headers: { Authorization: authHeader },
      body: fd,
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }

  async function deleteFor(authHeader) {
    const headers = authHeader ? { Authorization: authHeader } : {};
    const res = await fetch(endpointUrl('/api/profile/avatar'), {
      method: 'DELETE',
      headers,
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }

  it('returns 401 with Persian error when called without an authenticated session', async () => {
    const { status, body } = await deleteFor(null);
    assert.equal(status, 401);
    assert.ok(typeof body.error === 'string' && HAS_PERSIAN_RE.test(body.error), `Expected Persian 401 error, got: ${body.error}`);
    assert.equal(RAW_ENGLISH_ERR_RE.test(body.error), false);
  });

  it('returns 200 with clear Persian message when user has no avatar to delete', async () => {
    const { status, body } = await deleteFor(authHeaderUser1);
    assert.equal(status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.deleted, false);
    assert.equal(body.avatar_file, null);
    assert.ok(typeof body.message === 'string' && HAS_PERSIAN_RE.test(body.message));
    assert.equal(body.message, 'عکس پروفایلی برای حذف وجود ندارد');
  });

  it('deletes current user avatar file from disk and clears DB reference without affecting other users', async () => {
    const up1 = await uploadFor(authHeaderUser1, 'u1.png');
    const up2 = await uploadFor(authHeaderUser2, 'u2.png');
    assert.equal(up1.status, 200);
    assert.equal(up2.status, 200);

    const file1Path = path.join(tmpUploadDir, up1.body.avatar_file);
    const file2Path = path.join(tmpUploadDir, up2.body.avatar_file);
    assert.ok(fs.existsSync(file1Path));
    assert.ok(fs.existsSync(file2Path));

    const del1 = await deleteFor(authHeaderUser1);
    assert.equal(del1.status, 200);
    assert.equal(del1.body.ok, true);
    assert.equal(del1.body.deleted, true);
    assert.equal(del1.body.file_removed, true);
    assert.equal(del1.body.avatar_file, null);
    assert.equal(del1.body.message, 'عکس پروفایل با موفقیت حذف شد');

    assert.equal(fs.existsSync(file1Path), false, 'Deleted avatar file must be removed from disk');
    assert.equal(fs.existsSync(file2Path), true, 'Other user avatar file must remain untouched');

    const row1 = dbSqlite.query('SELECT avatar_file FROM users WHERE id = ?', ['user-del-1']).rows[0];
    const row2 = dbSqlite.query('SELECT avatar_file FROM users WHERE id = ?', ['user-del-2']).rows[0];
    assert.equal(row1.avatar_file, null, 'Current user DB avatar_file must be NULL');
    assert.equal(row2.avatar_file, up2.body.avatar_file, 'Other user DB avatar_file must remain untouched');

    const getOld = await fetch(endpointUrl(`/api/profile/avatar/${encodeURIComponent(up1.body.avatar_file)}`), {
      headers: { Authorization: authHeaderUser1 },
    });
    assert.equal(getOld.status, 404);
  });

  it('refuses path traversal or non-avatar filenames on disk while still clearing invalid DB reference', async () => {
    const outsideFile = path.join(tmpRoot, 'outside-guard.txt');
    const nonAvatarUpload = path.join(tmpUploadDir, 'evidence-guard.pdf');
    fs.writeFileSync(outsideFile, 'protected', 'utf8');
    fs.writeFileSync(nonAvatarUpload, '%PDF-1.4', 'utf8');

    // Case 1: traversal path stored in DB
    dbSqlite.query('UPDATE users SET avatar_file = ? WHERE id = ?', ['../outside-guard.txt', 'user-del-1']);
    const res1 = await deleteFor(authHeaderUser1);
    assert.equal(res1.status, 200);
    assert.equal(res1.body.deleted, true);
    assert.equal(res1.body.file_removed, false);
    assert.equal(fs.existsSync(outsideFile), true, 'Outside file MUST NOT be deleted');
    assert.equal(dbSqlite.query('SELECT avatar_file FROM users WHERE id = ?', ['user-del-1']).rows[0].avatar_file, null);

    // Case 2: non-avatar filename inside upload dir
    dbSqlite.query('UPDATE users SET avatar_file = ? WHERE id = ?', ['evidence-guard.pdf', 'user-del-1']);
    const res2 = await deleteFor(authHeaderUser1);
    assert.equal(res2.status, 200);
    assert.equal(res2.body.deleted, true);
    assert.equal(res2.body.file_removed, false);
    assert.equal(fs.existsSync(nonAvatarUpload), true, 'Non-avatar file in uploads dir MUST NOT be deleted');
    assert.equal(dbSqlite.query('SELECT avatar_file FROM users WHERE id = ?', ['user-del-1']).rows[0].avatar_file, null);
  });
});

describe('Profile avatar delete frontend UI & API contract', () => {
  it('hides delete button completely when user has no avatar', () => {
    const { ctx, dom } = createFrontendSandbox({ avatar_file: null });
    ctx.renderProfile();
    const html = dom.content.innerHTML;
    assert.equal(html.includes('id="pf_avatar_delete"'), false, 'Delete button must NOT render when user has no avatar');
    assert.equal(html.includes('حذف عکس پروفایل'), false);
    assert.equal(html.includes('id="pf_avatar_delete_confirm"'), false);
  });

  it('shows Persian delete button when avatar exists and requires Persian confirmation with cancel support', () => {
    let deleteCalls = 0;
    const { ctx, dom, getEl } = createFrontendSandbox(
      { avatar_file: 'avatar-existing-123.webp' },
      { deleteAvatar: async () => { deleteCalls++; return { ok: true, deleted: true, avatar_file: null, message: 'عکس پروفایل با موفقیت حذف شد' }; } }
    );

    ctx.renderProfile();
    const html = dom.content.innerHTML;
    assert.ok(html.includes('id="pf_avatar_delete"'));
    assert.ok(html.includes('حذف عکس پروفایل'));
    assert.ok(html.includes('id="pf_avatar_delete_confirm"'));
    assert.ok(html.includes('آیا از حذف عکس پروفایل خود مطمئن هستید؟'));
    assert.ok(html.includes('id="pf_avatar_delete_yes"') && html.includes('تأیید حذف'));
    assert.ok(html.includes('id="pf_avatar_delete_cancel"') && html.includes('لغو'));
    assert.ok(html.includes('id="pf_avatar_delete_confirm"') && html.includes('style="display:none"'));

    const confirmBox = getEl('pf_avatar_delete_confirm');
    confirmBox.style.display = 'none';

    ctx.requestAvatarDelete();
    assert.equal(deleteCalls, 0, 'Clicking delete button must ask confirmation first, not delete immediately');
    assert.equal(confirmBox.style.display, '');

    ctx.cancelAvatarDelete();
    assert.equal(deleteCalls, 0, 'Canceling confirmation must NOT call API.deleteAvatar');
    assert.equal(confirmBox.style.display, 'none');
    assert.equal(ctx.S.user.avatar_file, 'avatar-existing-123.webp');
  });

  it('deletes avatar on confirmation, updates UI state, removes delete button, and handles errors cleanly', async () => {
    let deleteCalls = 0;
    const { ctx, dom, toasts, getEl } = createFrontendSandbox(
      { avatar_file: 'avatar-existing-456.webp' },
      {
        deleteAvatar: async () => {
          deleteCalls++;
          if (deleteCalls === 1) {
            throw new Error('خطای موقت در حذف عکس');
          }
          return { ok: true, deleted: true, avatar_file: null, message: 'عکس پروفایل با موفقیت حذف شد' };
        },
      }
    );

    ctx.renderProfile();
    getEl('pf_avatar_delete_confirm');
    getEl('pf_avatar_delete');
    getEl('pf_avatar_delete_yes');
    getEl('pf_avatar_delete_cancel');

    // First attempt fails -> avatar preserved, Persian error toast shown, buttons re-enabled
    ctx.requestAvatarDelete();
    await ctx.confirmAvatarDelete();
    assert.equal(deleteCalls, 1);
    assert.equal(ctx.S.user.avatar_file, 'avatar-existing-456.webp');
    assert.equal(getEl('pf_avatar_delete_yes').disabled, false);
    assert.equal(toasts[toasts.length - 1].isErr, true);
    assert.equal(toasts[toasts.length - 1].msg, 'خطای موقت در حذف عکس');

    // Second attempt succeeds -> avatar cleared, button removed, Persian success toast shown
    await ctx.confirmAvatarDelete();
    assert.equal(deleteCalls, 2);
    assert.equal(ctx.S.user.avatar_file, null);
    assert.equal(toasts[toasts.length - 1].isErr, false);
    assert.equal(toasts[toasts.length - 1].msg, 'عکس پروفایل با موفقیت حذف شد');

    const afterHtml = dom.content.innerHTML;
    assert.equal(afterHtml.includes('avatar-existing-456.webp'), false, 'Deleted avatar image must be removed from UI');
    assert.equal(afterHtml.includes('id="pf_avatar_delete"'), false, 'Delete button must hide after deletion');
    assert.ok(afterHtml.includes('فایلی انتخاب نشده است'));
  });

  it('exposes API.deleteAvatar using DELETE /profile/avatar and defines overflow-safe CSS rules', () => {
    const apiSrc = fs.readFileSync(API_JS_PATH, 'utf8');
    assert.match(apiSrc, /deleteAvatar\s*\(\)\s*\{\s*return\s+this\.req\('\/profile\/avatar',\s*\{\s*method:\s*'DELETE'\s*\}\);?\s*\}/);

    const cssSrc = fs.readFileSync(APP_CSS_PATH, 'utf8');
    assert.ok(cssSrc.includes('.pf-avatar-del-btn'));
    assert.ok(cssSrc.includes('.pf-avatar-confirm'));
    assert.match(cssSrc, /\.pf-avatar-confirm\{[^}]*flex-wrap:wrap[^}]*max-width:100%/);
    assert.match(cssSrc, /\.pf-avatar-confirm-msg\{[^}]*overflow-wrap:anywhere/);
  });
});
