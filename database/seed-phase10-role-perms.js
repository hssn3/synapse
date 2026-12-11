/**
 * Migration (Phase 10.1): تکمیل مجوزهای مشاهده و ثبت وضعیت سنجه برای ۵ سمت عملیاتی
 * ---------------------------------------------------------------------------
 * - social_worker, it_manager, logistics_manager : افزودن edit_measure_status (و view_measure_status_readonly)
 * - nursing_office_assistant, head_nurse         : افزودن view_measure_status_readonly
 * - همگام‌سازی خودکار با جداول NIST (syncAllRoles)
 *
 * Idempotent: اجرای مجدد هیچ تغییری روی مجوزهای تکراری ایجاد نمی‌کند.
 */
'use strict';

const { db } = require('../src/config/database-sqlite');
const { syncAllRoles } = require('../src/services/rbac-sync');

const ROLE_PERMISSION_PATCHES = {
  social_worker: ['view_measure_status_readonly', 'edit_measure_status'],
  it_manager: ['view_measure_status_readonly', 'edit_measure_status'],
  logistics_manager: ['view_measure_status_readonly', 'edit_measure_status'],
  nursing_office_assistant: ['view_measure_status_readonly'],
  head_nurse: ['view_measure_status_readonly'],
};

function runMigration() {
  const selectStmt = db.prepare('SELECT id, code, permissions FROM roles WHERE code = ?');
  const updateStmt = db.prepare('UPDATE roles SET permissions = ? WHERE id = ?');

  let updatedRows = 0;
  for (const [roleCode, addList] of Object.entries(ROLE_PERMISSION_PATCHES)) {
    const rows = selectStmt.all(roleCode);
    for (const row of rows) {
      let cur = [];
      try {
        cur = JSON.parse(row.permissions || '[]');
        if (!Array.isArray(cur)) cur = [];
      } catch (e) {
        cur = [];
      }
      let changed = false;
      for (const perm of addList) {
        if (!cur.includes(perm)) {
          cur.push(perm);
          changed = true;
        }
      }
      if (changed) {
        updateStmt.run(JSON.stringify(cur), row.id);
        updatedRows++;
      }
    }
  }

  const syncRes = syncAllRoles();
  console.log(`[Seed Phase10RolePerms] ✅ ${updatedRows} نقش به‌روزرسانی شد (NIST sync: +${syncRes.added})`);
  return { ok: true, updatedRows, sync: syncRes };
}

module.exports = { runMigration, ROLE_PERMISSION_PATCHES };
if (require.main === module) { runMigration(); process.exit(0); }
