'use strict';

/**
 * سرویس پایش زنده ۱۲۱ سنجه ایمنی بیمار (★) و چرخه اعتبار/بازنگری خط‌مشی‌ها و SOPها (فاز ۷)
 * =========================================================================
 * ۱) اتصال خودکار ۱۲۱ سنجه ایمنی بیمار به رکوردهای زنده ۱۶ ماژول عملیاتی بیمارستان
 *    (خطاهای پزشکی/Never Events، FMEA، واکراند، جراحی ایمن، بهداشت دست/HAI،
 *     داروخانه/ADR/تلفیق، بانک خون، آزمایشگاه، تصویربرداری، تجهیزات PM، پسماند، بحران و...)
 * ۲) پایش سررسید بازنگری مدارک کنترل‌شده (controlled_documents):
 *    منقضی‌شده، سررسید تا ۳۰ روز، سررسید ۳۱ تا ۶۰ روز، بدون تاریخ بازنگری، معتبر
 *    + تمدید تک‌کلیکی بازنگری و زمان‌بندی خودکار اسناد بدون تاریخ.
 */

const { query, db } = require('../config/database-sqlite');

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(baseIso, days) {
  const base = baseIso && /^\d{4}-\d{2}-\d{2}/.test(baseIso) ? new Date(baseIso.slice(0, 10) + 'T00:00:00Z') : new Date();
  if (Number.isNaN(base.getTime())) return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  return new Date(base.getTime() + days * 86400000).toISOString().slice(0, 10);
}

function daysBetween(fromIso, toIso) {
  const a = new Date(fromIso.slice(0, 10) + 'T00:00:00Z');
  const b = new Date(toIso.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function safeModuleStats(sql, params) {
  try {
    const r = query(sql, params).rows[0];
    return {
      count: Number((r && r.cnt) || 0),
      recent_90d: Number((r && r.recent_cnt) || 0),
      last_activity: (r && r.last_dt) ? String(r.last_dt).slice(0, 10) : null,
    };
  } catch (e) {
    return { count: 0, recent_90d: 0, last_activity: null };
  }
}

// تعریف ۱۶ ماژول عملیاتی زنده متصل به سنجه‌های ایمنی بیمار
function getLiveOperationalModules(hospitalId) {
  const cutoff90 = addDaysIso(todayIso(), -90);

  const defs = [
    {
      key: 'errors',
      label: 'گزارش خطاها و Never Events',
      page: 'errors',
      icon: '🚨',
      sql: `SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN date(created_at) >= date(?) THEN 1 ELSE 0 END) AS recent_cnt,
                   MAX(created_at) AS last_dt
            FROM medical_error_reports WHERE hospital_id = ?`,
      params: [cutoff90, hospitalId],
    },
    {
      key: 'walkarounds',
      label: 'بازدید مدیریتی ایمنی (واکراند)',
      page: 'walkarounds',
      icon: '🚶',
      sql: `SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN date(COALESCE(visit_date, created_at)) >= date(?) THEN 1 ELSE 0 END) AS recent_cnt,
                   MAX(COALESCE(visit_date, created_at)) AS last_dt
            FROM management_walkarounds WHERE hospital_id = ?`,
      params: [cutoff90, hospitalId],
    },
    {
      key: 'fmea',
      label: 'تحلیل خطر فرآیندها (FMEA)',
      page: 'fmea',
      icon: '⚠️',
      sql: `SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN date(submitted_at) >= date(?) THEN 1 ELSE 0 END) AS recent_cnt,
                   MAX(submitted_at) AS last_dt
            FROM fmea_records WHERE hospital_id = ?`,
      params: [cutoff90, hospitalId],
    },
    {
      key: 'committees',
      label: 'صورت‌جلسات کمیته‌های بیمارستانی',
      page: 'committees',
      icon: '🏛️',
      sql: `SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN date(m.meeting_date) >= date(?) THEN 1 ELSE 0 END) AS recent_cnt,
                   MAX(m.meeting_date) AS last_dt
            FROM committee_meeting_minutes m
            JOIN committees c ON c.id = m.committee_id
            WHERE c.hospital_id = ?`,
      params: [cutoff90, hospitalId],
    },
    {
      key: 'safe_surgery',
      label: 'چک‌لیست جراحی ایمن (WHO)',
      page: 'clinical',
      icon: '🩺',
      sql: `SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN date(COALESCE(surgery_date, created_at)) >= date(?) THEN 1 ELSE 0 END) AS recent_cnt,
                   MAX(COALESCE(surgery_date, created_at)) AS last_dt
            FROM safe_surgery_checklists WHERE hospital_id = ?`,
      params: [cutoff90, hospitalId],
    },
    {
      key: 'fall_pressure',
      label: 'ارزیابی سقوط (Morse) و زخم فشاری (Braden)',
      page: 'clinical',
      icon: '🛏️',
      sql: `SELECT
              (SELECT COUNT(*) FROM morse_fall_assessments WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM braden_assessments WHERE hospital_id = ?) AS cnt,
              (SELECT COUNT(*) FROM morse_fall_assessments WHERE hospital_id = ? AND date(assessment_date) >= date(?)) +
              (SELECT COUNT(*) FROM braden_assessments WHERE hospital_id = ? AND date(assessment_date) >= date(?)) AS recent_cnt,
              MAX(dt) AS last_dt
            FROM (
              SELECT MAX(assessment_date) AS dt FROM morse_fall_assessments WHERE hospital_id = ?
              UNION ALL
              SELECT MAX(assessment_date) AS dt FROM braden_assessments WHERE hospital_id = ?
            )`,
      params: [hospitalId, hospitalId, hospitalId, cutoff90, hospitalId, cutoff90, hospitalId, hospitalId],
    },
    {
      key: 'hand_hygiene',
      label: 'ممیزی ۵ موقعیت بهداشت دست',
      page: 'infection',
      icon: '🧼',
      sql: `SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN date(audit_date) >= date(?) THEN 1 ELSE 0 END) AS recent_cnt,
                   MAX(audit_date) AS last_dt
            FROM hand_hygiene_audits WHERE hospital_id = ?`,
      params: [cutoff90, hospitalId],
    },
    {
      key: 'infection_hai',
      label: 'ترصد عفونت بیمارستانی (HAI) و آنتی‌بیوگرام',
      page: 'infection',
      icon: '🦠',
      sql: `SELECT
              (SELECT COUNT(*) FROM hai_cases WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM antibiograms WHERE hospital_id = ?) AS cnt,
              (SELECT COUNT(*) FROM hai_cases WHERE hospital_id = ? AND date(detected_date) >= date(?)) AS recent_cnt,
              (SELECT MAX(detected_date) FROM hai_cases WHERE hospital_id = ?) AS last_dt`,
      params: [hospitalId, hospitalId, hospitalId, cutoff90, hospitalId],
    },
    {
      key: 'pharmacy_safety',
      label: 'ایمنی دارو، زنجیره سرد، ADR و تلفیق دارویی',
      page: 'pharmacy',
      icon: '💊',
      sql: `SELECT
              (SELECT COUNT(*) FROM drug_temp_logs WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM drug_adverse_events WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM adr_reports WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM medication_reconciliations WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM crash_cart_stock WHERE hospital_id = ?) AS cnt,
              (SELECT COUNT(*) FROM drug_temp_logs WHERE hospital_id = ? AND date(log_date) >= date(?)) +
              (SELECT COUNT(*) FROM medication_reconciliations WHERE hospital_id = ? AND date(reconciled_date) >= date(?)) +
              (SELECT COUNT(*) FROM adr_reports WHERE hospital_id = ? AND date(report_date) >= date(?)) AS recent_cnt,
              (SELECT MAX(log_date) FROM drug_temp_logs WHERE hospital_id = ?) AS last_dt`,
      params: [hospitalId, hospitalId, hospitalId, hospitalId, hospitalId, hospitalId, cutoff90, hospitalId, cutoff90, hospitalId, cutoff90, hospitalId],
    },
    {
      key: 'blood_bank',
      label: 'هموویژیلانس، دمای خون و عوارض انتقال خون',
      page: 'blood',
      icon: '🩸',
      sql: `SELECT
              (SELECT COUNT(*) FROM blood_temp_logs WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM blood_adverse_events WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM blood_qc_records WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM blood_bags WHERE hospital_id = ?) AS cnt,
              (SELECT COUNT(*) FROM blood_temp_logs WHERE hospital_id = ? AND date(log_date) >= date(?)) +
              (SELECT COUNT(*) FROM blood_adverse_events WHERE hospital_id = ? AND date(event_date) >= date(?)) AS recent_cnt,
              (SELECT MAX(log_date) FROM blood_temp_logs WHERE hospital_id = ?) AS last_dt`,
      params: [hospitalId, hospitalId, hospitalId, hospitalId, hospitalId, cutoff90, hospitalId, cutoff90, hospitalId],
    },
    {
      key: 'lab_safety',
      label: 'کنترل کیفی آزمایشگاه و گزارش نتایج بحرانی',
      page: 'lab',
      icon: '🧪',
      sql: `SELECT
              (SELECT COUNT(*) FROM lab_qc_records WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM lab_critical_reports WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM critical_value_alerts WHERE hospital_id = ?) AS cnt,
              (SELECT COUNT(*) FROM lab_qc_records WHERE hospital_id = ? AND date(qc_date) >= date(?)) +
              (SELECT COUNT(*) FROM lab_critical_reports WHERE hospital_id = ? AND date(report_date) >= date(?)) AS recent_cnt,
              (SELECT MAX(qc_date) FROM lab_qc_records WHERE hospital_id = ?) AS last_dt`,
      params: [hospitalId, hospitalId, hospitalId, hospitalId, cutoff90, hospitalId, cutoff90, hospitalId],
    },
    {
      key: 'imaging_radiation',
      label: 'کنترل کیفی تصویربرداری، دوزیمتری و نتایج بحرانی',
      page: 'imaging',
      icon: '☢️',
      sql: `SELECT
              (SELECT COUNT(*) FROM imaging_qc WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM imaging_critical_reports WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM radiation_dosimetry WHERE hospital_id = ?) AS cnt,
              (SELECT COUNT(*) FROM imaging_qc WHERE hospital_id = ? AND date(performed_date) >= date(?)) +
              (SELECT COUNT(*) FROM imaging_critical_reports WHERE hospital_id = ? AND date(report_date) >= date(?)) AS recent_cnt,
              (SELECT MAX(performed_date) FROM imaging_qc WHERE hospital_id = ?) AS last_dt`,
      params: [hospitalId, hospitalId, hospitalId, hospitalId, cutoff90, hospitalId, cutoff90, hospitalId],
    },
    {
      key: 'equipment_pm',
      label: 'تجهیزات پزشکی، PM و کالیبراسیون',
      page: 'assets',
      icon: '⚙️',
      sql: `SELECT
              (SELECT COUNT(*) FROM facility_assets WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM asset_maintenance_logs WHERE hospital_id = ?) AS cnt,
              (SELECT COUNT(*) FROM asset_maintenance_logs WHERE hospital_id = ? AND date(done_date) >= date(?)) AS recent_cnt,
              (SELECT MAX(done_date) FROM asset_maintenance_logs WHERE hospital_id = ?) AS last_dt`,
      params: [hospitalId, hospitalId, hospitalId, cutoff90, hospitalId],
    },
    {
      key: 'waste_env',
      label: 'مدیریت پسماند عفونی/تیز و بهداشت محیط',
      page: 'waste',
      icon: '♻️',
      sql: `SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN date(log_date) >= date(?) THEN 1 ELSE 0 END) AS recent_cnt,
                   MAX(log_date) AS last_dt
            FROM medical_waste_logs WHERE hospital_id = ?`,
      params: [cutoff90, hospitalId],
    },
    {
      key: 'disaster_eop',
      label: 'مدیریت خطر بلایا (HVA و مانورهای بحران)',
      page: 'disaster',
      icon: '🧯',
      sql: `SELECT
              (SELECT COUNT(*) FROM disaster_drills WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM disaster_hazards WHERE hospital_id = ?) AS cnt,
              (SELECT COUNT(*) FROM disaster_drills WHERE hospital_id = ? AND date(drill_date) >= date(?)) AS recent_cnt,
              (SELECT MAX(drill_date) FROM disaster_drills WHERE hospital_id = ?) AS last_dt`,
      params: [hospitalId, hospitalId, hospitalId, cutoff90, hospitalId],
    },
    {
      key: 'patient_followup',
      label: 'پیگیری پس از ترخیص، بستری مجدد و شکایات',
      page: 'patientfocus',
      icon: '🤝',
      sql: `SELECT
              (SELECT COUNT(*) FROM pf_readmissions WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM patient_followups WHERE hospital_id = ?) +
              (SELECT COUNT(*) FROM patient_complaints_suggestions WHERE hospital_id = ?) AS cnt,
              (SELECT COUNT(*) FROM pf_readmissions WHERE hospital_id = ? AND date(created_at) >= date(?)) +
              (SELECT COUNT(*) FROM patient_complaints_suggestions WHERE hospital_id = ? AND date(created_at) >= date(?)) AS recent_cnt,
              (SELECT MAX(created_at) FROM pf_readmissions WHERE hospital_id = ?) AS last_dt`,
      params: [hospitalId, hospitalId, hospitalId, hospitalId, cutoff90, hospitalId, cutoff90, hospitalId],
    },
  ];

  const byKey = {};
  const list = [];
  for (const d of defs) {
    const st = safeModuleStats(d.sql, d.params);
    const entry = {
      key: d.key,
      label: d.label,
      page: d.page,
      icon: d.icon,
      count: st.count,
      recent_90d: st.recent_90d,
      last_activity: st.last_activity,
    };
    byKey[d.key] = entry;
    list.push(entry);
  }
  return { byKey, list };
}

// نگاشت دقیق کد هر سنجه ایمنی بیمار (نسل ششم) به ماژول‌های عملیاتی متناظر
function matchModuleKeysForMeasure(code) {
  const c = String(code || '').trim();
  if (c.startsWith('الف-1-4-')) return ['committees'];
  if (c === 'الف-1-5-3') return ['walkarounds'];
  if (c === 'الف-1-5-4') return ['errors', 'fmea'];
  if (c.startsWith('الف-1-5-')) return ['errors', 'walkarounds', 'fmea'];
  if (c === 'الف-1-6-4') return ['patient_followup'];
  if (c.startsWith('الف-1-6-')) return ['committees', 'equipment_pm'];
  if (c.startsWith('الف-2-')) return ['disaster_eop', 'equipment_pm'];
  if (c.startsWith('الف-6-4-')) return ['waste_env'];
  if (c.startsWith('الف-6-6-')) return ['imaging_radiation'];
  if (c.startsWith('الف-6-')) return ['waste_env', 'equipment_pm'];
  if (c.startsWith('الف-7-')) return ['equipment_pm'];
  if (c === 'ب-1-2-4' || c === 'ب-1-2-5' || c === 'ب-1-2-6') return ['blood_bank'];
  if (c === 'ب-1-3-1') return ['lab_safety', 'imaging_radiation'];
  if (c.startsWith('ب-1-5-')) return ['pharmacy_safety'];
  if (c.startsWith('ب-1-9-')) return ['patient_followup'];
  if (c.startsWith('ب-1-')) return ['fall_pressure', 'errors', 'patient_followup'];
  if (c.startsWith('ب-2-5-')) return ['pharmacy_safety', 'equipment_pm'];
  if (c.startsWith('ب-2-')) return ['errors', 'pharmacy_safety', 'fmea'];
  if (c.startsWith('ب-3-')) return ['safe_surgery', 'equipment_pm'];
  if (c.startsWith('ب-4-')) return ['patient_followup', 'safe_surgery'];
  if (c.startsWith('ب-5-4-')) return ['hand_hygiene'];
  if (c.startsWith('ب-5-')) return ['infection_hai', 'hand_hygiene'];
  if (c.startsWith('ب-6-')) return ['pharmacy_safety'];
  if (c.startsWith('ب-7-')) return ['imaging_radiation'];
  if (c.startsWith('ب-8-4-') || c.startsWith('ب-8-5-') || c.startsWith('ب-8-6-')) return ['blood_bank'];
  if (c.startsWith('ب-8-')) return ['lab_safety', 'blood_bank'];
  if (c.startsWith('ب-9-')) return ['patient_followup', 'pharmacy_safety'];
  if (c.startsWith('ج-1-')) return ['equipment_pm', 'disaster_eop'];
  if (c.startsWith('ج-2-6-5')) return ['errors', 'patient_followup'];
  if (c.startsWith('ج-2-')) return ['patient_followup'];
  return ['errors', 'committees'];
}

function getLiveSignalsForMeasure(hospitalId, measureCode) {
  const { byKey } = getLiveOperationalModules(hospitalId);
  const keys = matchModuleKeysForMeasure(measureCode);
  return keys.map((k) => byKey[k]).filter(Boolean);
}

/**
 * گزارش جامع پایش زنده ۱۲۱ سنجه ایمنی بیمار (★)
 */
function computeSafetySignalsReport(hospitalId, year) {
  const yr = String(year);
  const { byKey, list: modules } = getLiveOperationalModules(hospitalId);

  const rows = query(`
    SELECT
      m.id, m.code, COALESCE(m.statement, m.title) AS statement,
      m.weight_multiplier, m.measure_level, m.responsible_role,
      COALESCE(ms.status, 'not_reviewed') AS status,
      COALESCE(ev.cnt, 0) AS evidence_count,
      COALESCE(ca.open_cnt, 0) AS open_capa_count
    FROM accreditation_sections m
    LEFT JOIN measure_status ms
      ON ms.measure_id = m.id AND ms.hospital_id = ? AND CAST(ms.year AS TEXT) = ?
    LEFT JOIN (
      SELECT entity_id, COUNT(*) AS cnt
      FROM evidence_files
      WHERE hospital_id = ? AND entity_type = 'measure'
      GROUP BY entity_id
    ) ev ON ev.entity_id = m.id
    LEFT JOIN (
      SELECT measure_id, COUNT(*) AS open_cnt
      FROM measure_corrective_actions
      WHERE hospital_id = ? AND CAST(year AS TEXT) = ? AND status NOT IN ('بسته‌شده','تأییدشده','closed')
      GROUP BY measure_id
    ) ca ON ca.measure_id = m.id
    WHERE m.level_type = 'measure' AND m.patient_safety_flag = 1
    ORDER BY m.sort_order, m.code
  `, [hospitalId, yr, hospitalId, hospitalId, yr]).rows;

  const measures = [];
  let applicable = 0;
  let withLiveSignals = 0;
  let withUploadedEvidence = 0;
  let strongCount = 0;
  let operationalOnlyCount = 0;
  let blindSpotCount = 0;

  for (const r of rows) {
    if (r.status === 'not_applicable') continue;
    applicable++;
    const keys = matchModuleKeysForMeasure(r.code);
    const signals = keys.map((k) => byKey[k]).filter(Boolean);
    const liveTotal = signals.reduce((s, x) => s + (x.count || 0), 0);
    const evCount = Number(r.evidence_count || 0);

    if (liveTotal > 0) withLiveSignals++;
    if (evCount > 0) withUploadedEvidence++;

    let health = 'blind_spot';
    if (evCount > 0 && liveTotal > 0) {
      health = 'strong';
      strongCount++;
    } else if (liveTotal > 0) {
      health = 'operational_only';
      operationalOnlyCount++;
    } else if (evCount > 0) {
      health = 'file_only';
      strongCount++;
    } else {
      blindSpotCount++;
    }

    measures.push({
      id: r.id,
      code: r.code,
      statement: r.statement,
      status: r.status,
      weight: Number(r.weight_multiplier) || 1,
      level: Number(r.measure_level) || 1,
      responsible_role: r.responsible_role,
      evidence_count: evCount,
      open_capa_count: Number(r.open_capa_count || 0),
      live_total_records: liveTotal,
      health,
      signals,
    });
  }

  const healthOrder = { blind_spot: 1, operational_only: 2, file_only: 3, strong: 4 };
  measures.sort((a, b) =>
    (a.status === 'non_compliant' ? 0 : 1) - (b.status === 'non_compliant' ? 0 : 1) ||
    (healthOrder[a.health] || 9) - (healthOrder[b.health] || 9) ||
    b.weight - a.weight ||
    a.code.localeCompare(b.code, 'fa')
  );

  return {
    year: yr,
    summary: {
      total_safety_applicable: applicable,
      with_live_signals: withLiveSignals,
      live_coverage_pct: applicable > 0 ? Math.round((withLiveSignals / applicable) * 100) : 0,
      with_uploaded_evidence: withUploadedEvidence,
      strong_documented: strongCount,
      operational_only: operationalOnlyCount,
      blind_spots: blindSpotCount,
      active_modules: modules.filter((m) => m.count > 0).length,
      total_modules: modules.length,
    },
    modules,
    measures,
  };
}

/**
 * پایش وضعیت بازنگری و انقضای خط‌مشی‌ها، روش‌های اجرایی (SOP) و دستورالعمل‌ها
 */
function getSopReviewHealth(hospitalId) {
  const today = todayIso();
  const rows = query(`
    SELECT
      d.id, d.doc_code, d.title, d.doc_type, d.status, d.version_no, d.revision_no,
      d.issue_date, d.last_review_date, d.review_date, d.responsible_person,
      s.code AS section_code, s.title AS section_title
    FROM controlled_documents d
    LEFT JOIN accreditation_sections s ON s.id = d.section_id
    WHERE d.hospital_id = ? AND COALESCE(d.status, 'active') <> 'archived'
    ORDER BY d.review_date ASC, d.updated_at DESC
  `, [hospitalId]).rows;

  const buckets = {
    expired: [],
    due_30d: [],
    due_60d: [],
    unscheduled: [],
    valid: [],
  };

  for (const d of rows) {
    const rDate = d.review_date ? String(d.review_date).trim().slice(0, 10) : '';
    if (!rDate || !/^\d{4}-\d{2}-\d{2}$/.test(rDate)) {
      buckets.unscheduled.push({
        ...d,
        review_state: 'unscheduled',
        days_remaining: null,
        recommended_review_date: addDaysIso(d.last_review_date || d.issue_date || today, 365),
      });
      continue;
    }

    const diff = daysBetween(today, rDate);
    if (diff === null) {
      buckets.unscheduled.push({ ...d, review_state: 'unscheduled', days_remaining: null });
    } else if (diff < 0) {
      buckets.expired.push({ ...d, review_state: 'expired', days_remaining: diff });
    } else if (diff <= 30) {
      buckets.due_30d.push({ ...d, review_state: 'due_30d', days_remaining: diff });
    } else if (diff <= 60) {
      buckets.due_60d.push({ ...d, review_state: 'due_60d', days_remaining: diff });
    } else {
      buckets.valid.push({ ...d, review_state: 'valid', days_remaining: diff });
    }
  }

  return {
    as_of: today,
    summary: {
      total_active: rows.length,
      expired_count: buckets.expired.length,
      due_30d_count: buckets.due_30d.length,
      due_60d_count: buckets.due_60d.length,
      unscheduled_count: buckets.unscheduled.length,
      valid_count: buckets.valid.length,
      attention_needed: buckets.expired.length + buckets.due_30d.length,
    },
    expired: buckets.expired.slice(0, 60),
    due_30d: buckets.due_30d.slice(0, 60),
    due_60d: buckets.due_60d.slice(0, 40),
    unscheduled: buckets.unscheduled.slice(0, 60),
  };
}

/**
 * تمدید تک‌کلیکی بازنگری یک خط‌مشی / SOP (+۱ سال یا بازه دلخواه)
 */
function renewDocumentReview(hospitalId, docId, userId, opts = {}) {
  const existing = query(
    'SELECT id, doc_code, title, status, version_no, revision_no FROM controlled_documents WHERE id = ? AND hospital_id = ?',
    [docId, hospitalId]
  ).rows[0];
  if (!existing) return null;

  const today = todayIso();
  const months = Math.min(36, Math.max(3, Number(opts.months) || 12));
  const nextReview = opts.next_review_date && /^\d{4}-\d{2}-\d{2}$/.test(opts.next_review_date)
    ? opts.next_review_date
    : addDaysIso(today, months * 30);
  const nextStatus = existing.status === 'draft' && opts.activate_draft !== false ? 'active' : (existing.status || 'active');
  const nextRev = Number(existing.revision_no || 0) + 1;

  query(`
    UPDATE controlled_documents
    SET last_review_date = ?, review_date = ?, revision_no = ?, status = ?, updated_by = ?, updated_at = datetime('now')
    WHERE id = ? AND hospital_id = ?
  `, [today, nextReview, nextRev, nextStatus, userId || null, docId, hospitalId]);

  return {
    id: existing.id,
    doc_code: existing.doc_code,
    title: existing.title,
    last_review_date: today,
    review_date: nextReview,
    revision_no: nextRev,
    status: nextStatus,
  };
}

/**
 * زمان‌بندی خودکار تاریخ بازنگری سالانه برای اسناد بدون review_date
 */
function scheduleMissingDocumentReviews(hospitalId, userId) {
  const today = todayIso();
  const rows = query(`
    SELECT id, issue_date, last_review_date
    FROM controlled_documents
    WHERE hospital_id = ? AND COALESCE(status, 'active') <> 'archived'
      AND (review_date IS NULL OR TRIM(review_date) = '')
  `, [hospitalId]).rows;

  const upd = db.prepare(`
    UPDATE controlled_documents
    SET last_review_date = COALESCE(NULLIF(TRIM(last_review_date), ''), NULLIF(TRIM(issue_date), ''), ?),
        review_date = ?,
        updated_by = ?,
        updated_at = datetime('now')
    WHERE id = ? AND hospital_id = ?
  `);

  let updated = 0;
  const tx = db.transaction(() => {
    for (const r of rows) {
      const base = (r.last_review_date && /^\d{4}-\d{2}-\d{2}/.test(r.last_review_date))
        ? r.last_review_date.slice(0, 10)
        : ((r.issue_date && /^\d{4}-\d{2}-\d{2}/.test(r.issue_date)) ? r.issue_date.slice(0, 10) : today);
      let nextRev = addDaysIso(base, 365);
      // اگر تاریخ محاسبه‌شده در گذشته بود، به ۹۰ روز آینده منتقل شود تا در کارتابل بازنگری قرار گیرد و ناگهان منقضی نشود
      if (daysBetween(today, nextRev) < 15) {
        nextRev = addDaysIso(today, 90);
      }
      upd.run(today, nextRev, userId || null, r.id, hospitalId);
      updated++;
    }
  });
  tx();

  return { updated_count: updated, as_of: today };
}

module.exports = {
  getLiveOperationalModules,
  getLiveSignalsForMeasure,
  computeSafetySignalsReport,
  getSopReviewHealth,
  renewDocumentReview,
  scheduleMissingDocumentReviews,
};
