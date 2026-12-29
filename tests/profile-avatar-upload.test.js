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

const HAS_PERSIAN_RE = /[\u0600-\u06FF]/;
const RAW_ENGLISH_ERR_RE = /\b(File too large|Unexpected field|Invalid file|Bad Request|Internal Server Error|ENOENT|MulterError)\b/i;

// ==================== Isolated Temp DB & Temp Upload Dir ====================
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-profile-avatar-test-'));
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
  'role-test-1',
  'nurse',
  'پرستار',
  '[]'
);
seedDb.prepare(`
  INSERT INTO users (id, hospital_id, role_id, full_name, username, is_active, department, avatar_file)
  VALUES (?, ?, ?, ?, ?, 1, ?, NULL)
`).run('user-avatar-1', 'hosp-test-1', 'role-test-1', 'کاربر آزمایشی پروفایل', 'avatar_tester', 'داخلی');
seedDb.close();

const paths = require('../src/config/paths');
const config = require('../src/config/app');
const dbSqlite = require('../src/config/database-sqlite');
const profileRoutes = require('../src/modules/users/profile.routes');

function createFrontendSandbox(apiOverrides = {}) {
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
      user: {
        id: 'user-avatar-1',
        full_name: 'کاربر آزمایشی پروفایل',
        username: 'avatar_tester',
        role_code: 'nurse',
        role_title: 'پرستار',
        hospital_name: 'بیمارستان نمونه',
        profile_fields_enabled: true,
        avatar_file: null,
      },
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
      updateMyProfile: async (d) => ({ profile: d }),
      changePassword: async () => ({ ok: true }),
    }, apiOverrides),
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(KARTABL_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'reports-kartabl.js' });
  return { ctx, dom, toasts, getEl };
}

describe('Profile avatar upload backend (isolated temp SQLite DB & temp upload dir)', () => {
  let server;
  let serverPort;
  let authHeader;
  let validPngBuf;
  let validJpegBuf;

  const loopbackHost = ['127', '0', '0', '1'].join('.');
  const endpointUrl = (p) => ['http', '://', loopbackHost, ':', serverPort, p].join('');

  before(async () => {
    assert.equal(paths.dbPath, path.resolve(tmpDbFile), 'Test MUST use isolated temp SQLite DB');
    assert.equal(config.upload.dir, path.resolve(tmpUploadDir), 'Test MUST use isolated temp upload dir');

    validPngBuf = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 24, g: 128, b: 192 } },
    }).png().toBuffer();

    validJpegBuf = await sharp({
      create: { width: 20, height: 20, channels: 3, background: { r: 192, g: 80, b: 40 } },
    }).jpeg({ quality: 85 }).toBuffer();

    const token = jwt.sign({ id: 'user-avatar-1' }, config.jwt.secret, { expiresIn: '1h' });
    authHeader = `Bearer ${token}`;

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

  async function postAvatar(filename, mimeType, buffer) {
    const fd = new FormData();
    if (buffer !== null) {
      fd.append('file', new Blob([buffer], { type: mimeType }), filename);
    }
    const res = await fetch(endpointUrl('/api/profile/avatar'), {
      method: 'POST',
      headers: { Authorization: authHeader },
      body: fd,
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }

  it('accepts a valid small PNG image, stores compressed webp in temp dir, and serves it', async () => {
    const { status, body } = await postAvatar('small.png', 'image/png', validPngBuf);
    assert.equal(status, 200);
    assert.match(body.avatar_file, /^avatar-[0-9a-f-]+\.webp$/);

    const savedPath = path.join(tmpUploadDir, body.avatar_file);
    assert.ok(fs.existsSync(savedPath), 'Compressed avatar file must exist in temp upload dir');
    const meta = await sharp(savedPath).metadata();
    assert.equal(meta.format, 'webp');

    const dbRow = dbSqlite.query('SELECT avatar_file FROM users WHERE id = ?', ['user-avatar-1']).rows[0];
    assert.equal(dbRow.avatar_file, body.avatar_file);

    const getRes = await fetch(endpointUrl(`/api/profile/avatar/${encodeURIComponent(body.avatar_file)}`), {
      headers: { Authorization: authHeader },
    });
    assert.equal(getRes.status, 200);
    const servedBytes = Buffer.from(await getRes.arrayBuffer());
    assert.ok(servedBytes.length > 0);
  });

  it('replaces previous avatar cleanly with a valid small JPEG and cleans up old file', async () => {
    const beforeRow = dbSqlite.query('SELECT avatar_file FROM users WHERE id = ?', ['user-avatar-1']).rows[0];
    const oldFilename = beforeRow.avatar_file;
    assert.ok(oldFilename);

    const { status, body } = await postAvatar('small.jpg', 'image/jpeg', validJpegBuf);
    assert.equal(status, 200);
    assert.notEqual(body.avatar_file, oldFilename);
    assert.ok(fs.existsSync(path.join(tmpUploadDir, body.avatar_file)));

    await new Promise((r) => setTimeout(r, 80));
    assert.equal(fs.existsSync(path.join(tmpUploadDir, oldFilename)), false);
  });

  it('rejects unsupported file type (text/plain) with a Persian 400 error and preserves DB state', async () => {
    const beforeRow = dbSqlite.query('SELECT avatar_file FROM users WHERE id = ?', ['user-avatar-1']).rows[0];
    const { status, body } = await postAvatar('notes.txt', 'text/plain', Buffer.from('hello world'));
    assert.equal(status, 400);
    assert.ok(typeof body.error === 'string' && HAS_PERSIAN_RE.test(body.error), `Expected Persian error, got: ${body.error}`);
    assert.equal(RAW_ENGLISH_ERR_RE.test(body.error), false, `Must not return raw English error: ${body.error}`);

    const afterRow = dbSqlite.query('SELECT avatar_file FROM users WHERE id = ?', ['user-avatar-1']).rows[0];
    assert.equal(afterRow.avatar_file, beforeRow.avatar_file);
  });

  it('rejects PDF file on /profile/avatar with Persian image-only error', async () => {
    const { status, body } = await postAvatar('doc.pdf', 'application/pdf', Buffer.from('%PDF-1.4\n'));
    assert.equal(status, 400);
    assert.equal(body.error, 'فقط تصویر مجاز است');
  });

  it('rejects corrupt/spoofed image content with Persian validation error', async () => {
    const { status, body } = await postAvatar('fake.png', 'image/png', Buffer.from('not-really-a-png'));
    assert.equal(status, 400);
    assert.equal(body.error, 'محتوای فایل یک تصویر معتبر نیست');
  });

  it('rejects oversized file (> maxFileSize) with Persian size-limit error', async () => {
    const oversized = Buffer.alloc(config.upload.maxFileSize + 1024, 0x41);
    const { status, body } = await postAvatar('huge.png', 'image/png', oversized);
    assert.equal(status, 400);
    assert.equal(body.error, 'حجم فایل بیش از حد مجاز است');
    assert.equal(RAW_ENGLISH_ERR_RE.test(body.error), false);
  });

  it('rejects request with no file attached with Persian error', async () => {
    const { status, body } = await postAvatar(null, null, null);
    assert.equal(status, 400);
    assert.equal(body.error, 'فایلی ارسال نشده');
  });
});

describe('Profile avatar frontend UI flow (confirmation, cancel, and Persian validation)', () => {
  it('renders Persian labels and stages file on selection instead of auto-uploading', () => {
    let uploadCalls = 0;
    const { ctx, dom, getEl } = createFrontendSandbox({
      uploadAvatar: async () => { uploadCalls++; return { avatar_file: 'avatar-1.webp' }; },
    });

    ctx.renderProfile();
    const html = dom.content.innerHTML;
    assert.ok(html.includes('<label for="pf_avatar">عکس پروفایل</label>'));
    assert.ok(html.includes('انتخاب فایل'));
    assert.ok(html.includes('onchange="onAvatarFileSelected(this.files[0])"'), 'File input must stage selection, not auto-upload');
    assert.ok(html.includes('id="pf_avatar_save"') && html.includes('ذخیره عکس پروفایل'));
    assert.ok(html.includes('id="pf_avatar_cancel"') && html.includes('لغو'));
    assert.ok(html.includes('حداکثر ۵ مگابایت'));

    const nameEl = getEl('pf_avatar_name');
    const saveBtn = getEl('pf_avatar_save');
    const cancelBtn = getEl('pf_avatar_cancel');
    const inputEl = getEl('pf_avatar');
    inputEl.value = 'C:\\fakepath\\portrait.png';

    ctx.onAvatarFileSelected({ name: 'portrait.png', type: 'image/png', size: 120 * 1024 });
    assert.equal(uploadCalls, 0, 'Selecting a file must NOT auto-upload');
    assert.ok(nameEl.innerHTML.includes('آماده ذخیره:'));
    assert.ok(nameEl.innerHTML.includes('portrait.png'));
    assert.equal(saveBtn.style.display, '');
    assert.equal(cancelBtn.style.display, '');

    ctx.cancelAvatarSelection();
    assert.equal(uploadCalls, 0);
    assert.equal(inputEl.value, '');
    assert.equal(nameEl.innerHTML, 'فایلی انتخاب نشده است');
    assert.equal(saveBtn.style.display, 'none');
    assert.equal(cancelBtn.style.display, 'none');
  });

  it('rejects invalid file type and oversized file on client with Persian error toasts', () => {
    let uploadCalls = 0;
    const { ctx, toasts, getEl } = createFrontendSandbox({
      uploadAvatar: async () => { uploadCalls++; return { avatar_file: 'avatar-1.webp' }; },
    });
    getEl('pf_avatar_name');
    getEl('pf_avatar_save');
    getEl('pf_avatar_cancel');
    getEl('pf_avatar');

    ctx.onAvatarFileSelected({ name: 'malware.exe', type: 'application/x-msdownload', size: 4096 });
    assert.equal(uploadCalls, 0);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].isErr, true);
    assert.ok(HAS_PERSIAN_RE.test(toasts[0].msg) && toasts[0].msg.includes('نوع فایل مجاز نیست'));

    ctx.onAvatarFileSelected({ name: 'huge.jpg', type: 'image/jpeg', size: 6 * 1024 * 1024 });
    assert.equal(uploadCalls, 0);
    assert.equal(toasts.length, 2);
    assert.equal(toasts[1].isErr, true);
    assert.ok(HAS_PERSIAN_RE.test(toasts[1].msg) && toasts[1].msg.includes('حجم فایل بیش از حد مجاز است'));
  });

  it('uploads staged file only when user confirms via submitAvatarUpload and resets cleanly on server error', async () => {
    let uploadCalls = 0;
    const { ctx, toasts, getEl } = createFrontendSandbox({
      uploadAvatar: async () => {
        uploadCalls++;
        if (uploadCalls === 1) return { avatar_file: 'avatar-saved.webp' };
        throw new Error('محتوای فایل یک تصویر معتبر نیست');
      },
    });
    getEl('pf_avatar_name');
    getEl('pf_avatar_save');
    getEl('pf_avatar_cancel');
    getEl('pf_avatar');

    ctx.onAvatarFileSelected({ name: 'ok.webp', type: 'image/webp', size: 30 * 1024 });
    assert.equal(uploadCalls, 0);

    await ctx.submitAvatarUpload();
    assert.equal(uploadCalls, 1);
    assert.equal(ctx.S.user.avatar_file, 'avatar-saved.webp');
    assert.equal(toasts[toasts.length - 1].isErr, false);
    assert.ok(toasts[toasts.length - 1].msg.includes('به‌روزرسانی شد'));

    ctx.onAvatarFileSelected({ name: 'broken.png', type: 'image/png', size: 2048 });
    await ctx.submitAvatarUpload();
    assert.equal(uploadCalls, 2);
    assert.equal(getEl('pf_avatar_name').innerHTML, 'فایلی انتخاب نشده است');
    assert.equal(getEl('pf_avatar_save').style.display, 'none');
    assert.equal(toasts[toasts.length - 1].isErr, true);
    assert.equal(toasts[toasts.length - 1].msg, 'محتوای فایل یک تصویر معتبر نیست');
  });
});
