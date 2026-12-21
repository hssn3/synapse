/**
 * seed-form-permissions.js
 * ---------------------------------------------------------------------------
 * اصل حداقل دسترسی (Fail-Closed / Least Privilege):
 * پیش‌فرض هر فرم «بسته» است. هیچ دسترسی سراسری به ۱۴ سمت روی همهٔ فرم‌ها داده
 * نمی‌شود؛ هر فرم فقط برای سمت‌های لازم همان فرم در FORM_ACL_MAP مجوز می‌گیرد و
 * سطرهای اضافی/گستردهٔ قدیمی پاک‌سازی می‌شوند.
 */
const { db } = require('../src/config/database-sqlite');
const crypto = require('crypto');

const ACL_FILLER = { can_view: 1, can_fill: 1, can_edit: 0, can_approve: 0, can_delete: 0 };
const ACL_APPROVER = { can_view: 1, can_fill: 0, can_edit: 1, can_approve: 1, can_delete: 0 };
const ACL_HEAD_NURSE = { can_view: 1, can_fill: 1, can_edit: 1, can_approve: 1, can_delete: 0 };
const ACL_ADMIN = { can_view: 1, can_fill: 1, can_edit: 1, can_approve: 1, can_delete: 1 };

// نگاشت صریح حداقل دسترسی به‌تفکیک slug فرم — فرم‌های خارج از این فهرست پیش‌فرض بسته می‌مانند.
const FORM_ACL_MAP = {
  'monthly-program': {
    staff_nurse: { ...ACL_FILLER, field_rules: { head_nurse_notes: 'read_only' } },
    nurse: { ...ACL_FILLER, field_rules: { head_nurse_notes: 'read_only' } },
    nursing_office_assistant: { ...ACL_FILLER, field_rules: { head_nurse_notes: 'read_only' } },
    head_nurse: { ...ACL_HEAD_NURSE, field_rules: null },
    clinical_supervisor: { ...ACL_APPROVER, field_rules: null },
    supervisor_clinical: { ...ACL_APPROVER, field_rules: null },
    nursing_director: { ...ACL_APPROVER, field_rules: null },
    admin: { ...ACL_ADMIN, field_rules: null },
  },
};

function ensure(formId, roleCode, acl, fieldRules) {
  const existing = db.prepare('SELECT id FROM form_permissions WHERE form_id = ? AND role_code = ?').get(formId, roleCode);
  const rulesStr = fieldRules ? JSON.stringify(fieldRules) : null;
  if (existing) {
    db.prepare(`
      UPDATE form_permissions SET can_view=?, can_fill=?, can_edit=?, can_approve=?, can_delete=?, field_rules_json=?
      WHERE id = ?
    `).run(acl.can_view, acl.can_fill, acl.can_edit, acl.can_approve, acl.can_delete, rulesStr, existing.id);
    return 'updated';
  }
  db.prepare(`
    INSERT INTO form_permissions (id, form_id, role_code, can_view, can_fill, can_edit, can_approve, can_delete, field_rules_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), formId, roleCode, acl.can_view, acl.can_fill, acl.can_edit, acl.can_approve, acl.can_delete, rulesStr);
  return 'inserted';
}

function runSeed() {
  const forms = db.prepare('SELECT id, slug FROM forms').all();
  let upserts = 0;
  let pruned = 0;

  for (const f of forms) {
    const roleMap = FORM_ACL_MAP[f.slug];
    if (roleMap) {
      const allowedRoles = Object.keys(roleMap);
      const placeholders = allowedRoles.map(() => '?').join(',');
      const del = db.prepare(`DELETE FROM form_permissions WHERE form_id = ? AND role_code NOT IN (${placeholders})`).run(f.id, ...allowedRoles);
      pruned += del.changes || 0;

      for (const [roleCode, spec] of Object.entries(roleMap)) {
        ensure(f.id, roleCode, spec, spec.field_rules || null);
        upserts++;
      }
      console.log('[form-acl]', f.slug.padEnd(30), '->', allowedRoles.length, 'سمت مجاز (حداقل دسترسی)');
    } else if (/^custom-survey-/i.test(f.slug)) {
      // فرم‌های سفارشی بدون ACL اختصاصی نباید دسترسی پیش‌فرض گسترده داشته باشند (Fail-Closed)
      const del = db.prepare('DELETE FROM form_permissions WHERE form_id = ?').run(f.id);
      pruned += del.changes || 0;
    }
  }

  const totalRows = db.prepare('SELECT COUNT(*) c FROM form_permissions').get().c;
  console.log('[form-acl] تضمین‌شده:', upserts, '| پاک‌سازی‌شده:', pruned, '| کل سطرهای form_permissions:', totalRows);
  return { upserts, pruned, totalRows };
}

if (require.main === module) {
  runSeed();
}

module.exports = { FORM_ACL_MAP, runSeed };
