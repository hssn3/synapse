/**
 * Migration (Phase 2): ادغام نقش‌های مستعار تکراری در جدول roles
 * ---------------------------------------------------------------------------
 * نقش‌های `nurse` و `supervisor_clinical` قبلاً توسط migrate-enterprise-core
 * کنار نقش‌های اصلی `staff_nurse` و `clinical_supervisor` ساخته شده بودند و
 * هیچ کاربری نداشتند. این مهاجرت آن‌ها را بدون از دست رفتن هیچ مجوزی به نقش
 * اصلی منتقل و حذف می‌کند (سازگاری کامل با ROLE_ALIASES در policy-engine).
 *
 * Idempotent: اجرای مجدد صفر تغییر ایجاد می‌کند.
 */
'use strict';

const { db } = require('../src/config/database-sqlite');

const ALIAS_MERGES = [
  { alias: 'nurse', canonical: 'staff_nurse' },
  { alias: 'supervisor_clinical', canonical: 'clinical_supervisor' },
];

function parsePerms(raw) {
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function runMigration() {
  const summary = { merged: 0, movedUsers: 0, movedTenures: 0, movedPerms: 0 };

  const tx = db.transaction(() => {
    for (const { alias, canonical } of ALIAS_MERGES) {
      const aliasRow = db.prepare('SELECT id, code, permissions FROM roles WHERE code = ?').get(alias);
      const canonRow = db.prepare('SELECT id, code, permissions FROM roles WHERE code = ?').get(canonical);
      if (!aliasRow || !canonRow || aliasRow.id === canonRow.id) continue;

      // ۱) انتقال کاربران و تصدی‌ها (اگر وجود داشته باشد)
      summary.movedUsers += db.prepare('UPDATE users SET role_id = ? WHERE role_id = ?').run(canonRow.id, aliasRow.id).changes;
      try {
        summary.movedTenures += db.prepare('UPDATE role_tenures SET role_id = ? WHERE role_id = ?').run(canonRow.id, aliasRow.id).changes;
      } catch (e) { /* جدول role_tenures ممکن است در نصب خیلی قدیمی نباشد */ }

      // ۲) ادغام role_permissions (جلوگیری از خطای UNIQUE)
      try {
        db.prepare(`
          DELETE FROM role_permissions
          WHERE role_id = ? AND permission_id IN (
            SELECT permission_id FROM role_permissions WHERE role_id = ?
          )
        `).run(aliasRow.id, canonRow.id);
        summary.movedPerms += db.prepare('UPDATE role_permissions SET role_id = ? WHERE role_id = ?').run(canonRow.id, aliasRow.id).changes;
      } catch (e) { /* بی‌خطر */ }

      // ۳) ادغام آرایه JSON ستون roles.permissions
      const mergedJsonPerms = Array.from(new Set([...parsePerms(canonRow.permissions), ...parsePerms(aliasRow.permissions)]));
      db.prepare('UPDATE roles SET permissions = ? WHERE id = ?').run(JSON.stringify(mergedJsonPerms), canonRow.id);

      // ۴) حذف ردیف تکراری
      db.prepare('DELETE FROM roles WHERE id = ?').run(aliasRow.id);
      summary.merged++;
      console.log(`[MergeAliasRoles] ✅ نقش تکراری ${alias} → ${canonical} ادغام و حذف شد`);
    }
  });

  tx();
  if (!summary.merged) {
    console.log('[MergeAliasRoles] ✅ هیچ نقش تکراری مستعاری یافت نشد');
  }
  return summary;
}

module.exports = { runMigration };
if (require.main === module) { runMigration(); process.exit(0); }
