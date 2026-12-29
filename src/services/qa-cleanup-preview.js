'use strict';
/**
 * پیش‌نمایش فقط‌خواندنی و شمارشی رکوردهای دارای نشان QA صریح
 * ============================================================
 * - کاملاً فقط‌خواندنی (تنها SELECT COUNT و PRAGMA table_info؛ بدون DELETE/UPDATE/INSERT).
 * - فقط شمارش به تفکیک جدول برمی‌گرداند؛ بدون محتوای رکورد و بدون نام شخص یا بیمارستان.
 * - فقط رکوردهایی که نشان QA صریح دارند (مانند متن دقیق «تست» در فیلدهای متنی اصلی) شمرده می‌شوند.
 * - این شمارش تقریبی و نیازمند بازبینی انسانی است و پاک‌سازی دسته‌ای امن نیست.
 */
const path = require('path');

const SAFE_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

const EXCLUDED_TABLES = new Set([
  'schema_migrations',
  'jwt_blocklist',
  'permissions',
  'role_permissions',
  'resource_policies',
  'gen6_rankings',
  'accreditation_sections',
  'platform_settings',
  'assistant_personas',
  'example_seed_log',
  'medical_error_types',
  'super_admins',
  'super_audit_log',
  'audit_log',
  'error_log',
  'deleted_records',
  'reminder_cron_logs',
]);

const PRIMARY_TEXT_COLUMNS = new Set([
  'title', 'name', 'subject', 'topic', 'description', 'summary', 'content', 'body',
  'note', 'notes', 'comment', 'text', 'finding', 'findings', 'finding_summary',
  'action_text', 'reason', 'label', 'item_name', 'program_title', 'procedure_name',
  'test_name', 'drug_name', 'generic_name', 'scenario', 'free_text_notes',
  'full_name', 'patient_name', 'person_name', 'reporter_name', 'donor_name',
  'staff_name', 'lab_name', 'disease', 'poisoning', 'reference', 'question_text',
  'decree_text', 'purpose', 'scope', 'work_method', 'corrective_action',
  'corrective_actions', 'root_cause', 'root_causes', 'failure_modes', 'effects',
  'patient_response', 'investigation_result', 'decision_note', 'resolution_note',
  'review_note', 'ack_note', 'change_note', 'storage_note', 'events', 'actions',
  'handover', 'issues', 'lesson', 'action', 'query', 'response',
]);

const JSON_TEXT_COLUMNS = new Set(['data_json', 'form_data']);

const TEXT_EXACT_VALUES = ['تست'];
const TEXT_LIKE_PATTERNS = [
  'تست %',
  '% تست',
  '% تست %',
  'تست-%',
  'تست_%',
  'تست:%',
  'تست\u200c%',
  '%-تست',
  '%_تست',
  '%\u200cتست',
  '[تست]%',
];
const LOWER_EXACT_VALUES = ['qa'];
const LOWER_LIKE_PATTERNS = [
  'qa %',
  'qa-%',
  'qa_%',
  '[qa]%',
  '% qa',
  '% qa %',
];
const JSON_LIKE_PATTERNS = [
  '%"تست"%',
  '%"تست %',
  '% تست"%',
  '%"[QA]%',
  '%"QA %',
];

const DISCLAIMER_FA =
  'این شمارش فقط‌خواندنی و تقریبی است، نیازمند بازبینی انسانی است و پاک‌سازی دسته‌ای امن نیست. هیچ رکوردی حذف نشده و هیچ مسیر حذفی وجود ندارد.';

function buildColumnCondition(colName, isJsonColumn, params) {
  const quoted = `"${colName}"`;
  const parts = [];

  if (isJsonColumn) {
    for (const pat of JSON_LIKE_PATTERNS) {
      parts.push(`${quoted} LIKE ?`);
      params.push(pat);
    }
    return `(${quoted} IS NOT NULL AND (${parts.join(' OR ')}))`;
  }

  for (const exact of TEXT_EXACT_VALUES) {
    parts.push(`TRIM(${quoted}) = ?`);
    params.push(exact);
  }
  for (const pat of TEXT_LIKE_PATTERNS) {
    parts.push(`TRIM(${quoted}) LIKE ?`);
    params.push(pat);
  }
  for (const exact of LOWER_EXACT_VALUES) {
    parts.push(`LOWER(TRIM(${quoted})) = ?`);
    params.push(exact);
  }
  for (const pat of LOWER_LIKE_PATTERNS) {
    parts.push(`LOWER(TRIM(${quoted})) LIKE ?`);
    params.push(pat);
  }

  return `(${quoted} IS NOT NULL AND (${parts.join(' OR ')}))`;
}

function buildQaCleanupPreview(dbInstance) {
  const db = dbInstance || require('../config/database-sqlite').db;
  const tableRows = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .all();

  const tables = [];
  const countsByTable = {};
  let tablesScanned = 0;
  let totalMatchedRecords = 0;

  for (const row of tableRows) {
    const tableName = row && row.name;
    if (!tableName || !SAFE_IDENT.test(tableName) || EXCLUDED_TABLES.has(tableName)) {
      continue;
    }

    const colInfos = db.prepare(`PRAGMA table_info("${tableName}")`).all();
    const textCols = [];
    const jsonCols = [];

    for (const col of colInfos) {
      const colName = col && col.name;
      if (!colName || !SAFE_IDENT.test(colName)) continue;
      if (PRIMARY_TEXT_COLUMNS.has(colName)) {
        textCols.push(colName);
      } else if (JSON_TEXT_COLUMNS.has(colName)) {
        jsonCols.push(colName);
      }
    }

    if (textCols.length === 0 && jsonCols.length === 0) {
      continue;
    }

    tablesScanned += 1;
    const params = [];
    const conditions = [];
    for (const c of textCols) {
      conditions.push(buildColumnCondition(c, false, params));
    }
    for (const c of jsonCols) {
      conditions.push(buildColumnCondition(c, true, params));
    }

    const sql = `SELECT COUNT(*) AS total_rows, COALESCE(SUM(CASE WHEN (${conditions.join(' OR ')}) THEN 1 ELSE 0 END), 0) AS matched_count FROM "${tableName}"`;
    const stats = db.prepare(sql).get(...params);
    const matchedCount = Number(stats && stats.matched_count) || 0;
    const totalRows = Number(stats && stats.total_rows) || 0;

    if (matchedCount > 0) {
      tables.push({
        table: tableName,
        matched_count: matchedCount,
        total_rows: totalRows,
      });
      countsByTable[tableName] = matchedCount;
      totalMatchedRecords += matchedCount;
    }
  }

  tables.sort((a, b) => (b.matched_count - a.matched_count) || a.table.localeCompare(b.table));

  return {
    mode: 'read_only_count_preview',
    read_only: true,
    deletion_supported: false,
    safe_for_bulk_delete: false,
    requires_human_review: true,
    disclaimer_fa: DISCLAIMER_FA,
    generated_at: new Date().toISOString(),
    criteria: {
      explicit_qa_only: true,
      primary_marker: 'تست',
      secondary_marker: 'QA',
      note_fa:
        'فقط رکوردهایی که نشان QA صریح (مانند متن دقیق «تست» یا نشانه صریح QA) در فیلدهای متنی اصلی دارند شمرده شده‌اند.',
    },
    summary: {
      tables_scanned: tablesScanned,
      tables_with_matches: tables.length,
      total_matched_records: totalMatchedRecords,
    },
    tables,
    counts_by_table: countsByTable,
  };
}

if (require.main === module) {
  const Database = require('better-sqlite3');
  const dbPath = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(__dirname, '../../database/hospital.db');
  const roDb = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    const preview = buildQaCleanupPreview(roDb);
    process.stdout.write(`${JSON.stringify(preview, null, 2)}\n`);
  } finally {
    roDb.close();
  }
}

module.exports = {
  buildQaCleanupPreview,
  DISCLAIMER_FA,
  EXCLUDED_TABLES,
  PRIMARY_TEXT_COLUMNS,
  JSON_TEXT_COLUMNS,
};
