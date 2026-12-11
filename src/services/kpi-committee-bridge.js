'use strict';

/**
 * سرویس فاز ۸:
 * ۱) پل زنده کمیته‌های بیمارستانی و شاخص‌های عملکردی (KPI) به محورها و سنجه‌های نسل ششم
 * ۲) مدیریت پروفایل خدمات تخصصی مرکز و اعمال هوشمند وضعیت «غیرقابل ارزیابی» (Smart not_applicable)
 */

const { query, db } = require('../config/database-sqlite');
const { uuid } = require('../utils/db');
const gen6Scoring = require('./gen6-scoring');

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(fromIso, toIso) {
  if (!fromIso || !toIso) return null;
  const a = new Date(String(fromIso).slice(0, 10) + 'T00:00:00Z');
  const b = new Date(String(toIso).slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// نگاشت کمیته‌های بیمارستانی به محورهای اعتباربخشی نسل ششم
const COMMITTEE_AXIS_MAP = {
  quality: ['الف-1'],
  accreditation: ['الف-1', 'ج-2'],
  executive: ['الف-1'],
  risk_disaster: ['الف-2'],
  occupational_safety: ['الف-3'],
  nursing_management: ['الف-4', 'ب-1'],
  him_it: ['الف-5'],
  environmental_health: ['الف-6'],
  pharmacy_equipment: ['الف-7', 'ب-6'],
  pharmacoeconomics: ['الف-1', 'ب-6'],
  pharmacy: ['ب-6'],
  mortality_morbidity: ['ب-1', 'ب-3'],
  emergency: ['ب-2'],
  neonatal_resuscitation: ['ب-4'],
  breastfeeding: ['ب-4'],
  safe_delivery: ['ب-4'],
  perinatal_mortality: ['ب-4'],
  child_mortality: ['ب-4', 'ب-1'],
  infection_control: ['ب-5'],
  blood_bank: ['ب-8'],
  blood: ['ب-8'],
  ethics: ['ج-2'],
  patient_education: ['ب-1', 'ج-2'],
  education: ['الف-3', 'ب-1'],
};

// ۱۴ بسته خدمات تخصصی/اختیاری کتاب نسل ششم برای اعمال هوشمند not_applicable
const SPECIALTY_SERVICE_PACKS = [
  {
    key: 'psychiatric',
    title: 'بخش و خدمات روان‌پزشکی (بسته تخصصی)',
    axis: 'ب-1 / ج-1',
    default_enabled: false,
    codes: [
      'ب-1-10-1', 'ب-1-10-2', 'ب-1-10-3', 'ب-1-10-4', 'ب-1-10-5',
      'ج-1-5-7', 'ج-1-5-8', 'ج-1-5-9', 'ج-1-5-10', 'ج-1-5-11', 'ج-1-5-12',
      'ج-1-5-13', 'ج-1-5-14', 'ج-1-5-15', 'ج-1-5-16', 'ج-1-5-17', 'ج-1-5-18',
    ],
    na_reason: 'تخصصی مراکز روان‌پزشکی — بیمارستان فاقد بخش بستری روان‌پزشکی است',
  },
  {
    key: 'maternity_nicu',
    title: 'زایشگاه، مادر و نوزاد و NICU',
    axis: 'ب-4',
    default_enabled: true,
    codes: [
      'ب-4-1-1', 'ب-4-1-2', 'ب-4-1-3',
      'ب-4-2-1', 'ب-4-2-2', 'ب-4-2-3', 'ب-4-2-4', 'ب-4-2-5',
      'ب-4-3-1', 'ب-4-3-2', 'ب-4-3-3', 'ب-4-3-4', 'ب-4-3-5', 'ب-4-3-6',
      'ب-4-4-1', 'ب-4-4-2',
    ],
    na_reason: 'بیمارستان فاقد بخش زایشگاه، زنان و زایمان و مراقبت ویژه نوزادان (NICU) است',
  },
  {
    key: 'chemotherapy',
    title: 'خدمات شیمی‌درمانی و آماده‌سازی داروهای سایتوتوکسیک',
    axis: 'ب-6 / ب-9',
    default_enabled: true,
    codes: ['ب-6-1-7', 'ب-9-2-5'],
    na_reason: 'بیمارستان فاقد واحد شیمی‌درمانی و آماده‌سازی داروهای سایتوتوکسیک است',
  },
  {
    key: 'radiotherapy',
    title: 'خدمات رادیوتراپی',
    axis: 'ب-9',
    default_enabled: true,
    codes: ['ب-9-2-6'],
    na_reason: 'بیمارستان فاقد بخش و دستگاه رادیوتراپی است',
  },
  {
    key: 'nuclear_medicine',
    title: 'پزشکی هسته‌ای و پسماندهای پرتوزا',
    axis: 'ب-9 / الف-6',
    default_enabled: true,
    codes: ['ب-9-2-7', 'الف-6-4-5'],
    na_reason: 'بیمارستان فاقد واحد پزشکی هسته‌ای و مواد رادیواکتیو/پرتوزا است',
  },
  {
    key: 'angiography',
    title: 'بخش آنژیوگرافی و کت‌لب قلب',
    axis: 'ب-9',
    default_enabled: true,
    codes: ['ب-9-2-11'],
    na_reason: 'بیمارستان فاقد بخش آنژیوگرافی و کت‌لب است',
  },
  {
    key: 'hemodialysis',
    title: 'بخش همودیالیز',
    axis: 'ب-9',
    default_enabled: true,
    codes: ['ب-9-2-3'],
    na_reason: 'بیمارستان فاقد بخش همودیالیز است',
  },
  {
    key: 'peritoneal_dialysis',
    title: 'خدمات دیالیز صفاقی',
    axis: 'ب-9',
    default_enabled: true,
    codes: ['ب-9-2-4'],
    na_reason: 'بیمارستان فاقد واحد دیالیز صفاقی است',
  },
  {
    key: 'endoscopy',
    title: 'واحد اسکوپی (آندوسکوپی / کولونوسکوپی / برونکوسکوپی)',
    axis: 'ب-9',
    default_enabled: true,
    codes: ['ب-9-2-2'],
    na_reason: 'بیمارستان فاقد واحد اسکوپی است',
  },
  {
    key: 'hemophilia_thalassemia',
    title: 'بخش هموفیلی و تالاسمی',
    axis: 'ب-9',
    default_enabled: true,
    codes: ['ب-9-2-1'],
    na_reason: 'بیمارستان فاقد واحد اختصاصی هموفیلی و تالاسمی است',
  },
  {
    key: 'infertility',
    title: 'مرکز درمان ناباروری',
    axis: 'ب-9',
    default_enabled: true,
    codes: ['ب-9-2-8'],
    na_reason: 'بیمارستان فاقد مرکز تخصصی درمان ناباروری است',
  },
  {
    key: 'metabolic',
    title: 'خدمات بیماری‌های متابولیک ارثی',
    axis: 'ب-9',
    default_enabled: true,
    codes: ['ب-9-2-9'],
    na_reason: 'بیمارستان فاقد واحد تشخیص و درمان بیماری‌های متابولیک ارثی است',
  },
  {
    key: 'persian_medicine',
    title: 'سلامتکده و خدمات طب ایرانی',
    axis: 'ب-9',
    default_enabled: true,
    codes: ['ب-9-2-10'],
    na_reason: 'بیمارستان فاقد کلینیک و خدمات طب ایرانی است',
  },
  {
    key: 'organ_donation',
    title: 'برنامه شناسایی و اهدای عضو بیماران مرگ مغزی',
    axis: 'ب-1',
    default_enabled: true,
    codes: ['ب-1-3-5'],
    na_reason: 'بیمارستان فاقد بخش ICU پذیرش بیماران مرگ مغزی/فراهم‌آوری عضو است',
  },
];

function evaluateKpiTarget(kpi, val) {
  if (val === null || val === undefined || kpi.target_value === null || kpi.target_value === undefined) {
    return { status: 'no_data', gap: 0 };
  }
  const v = Number(val);
  const t = Number(kpi.target_value);
  const higherBetter = kpi.desirability === 'کاهنده' ? false : (kpi.desirability === 'افزاینده' ? true : Number(kpi.higher_is_better) !== 0);

  if (higherBetter) {
    if (v >= t) return { status: 'on_target', gap: round2(v - t) };
    const ratio = t !== 0 ? (t - v) / Math.abs(t) : 1;
    return { status: ratio >= 0.15 ? 'critical' : 'warning', gap: round2(v - t) };
  }
  // کاهنده (lower is better)
  if (v <= t) return { status: 'on_target', gap: round2(t - v) };
  const ratio = t !== 0 ? (v - t) / Math.abs(t) : 1;
  return { status: ratio >= 0.15 || (t === 0 && v > 0) ? 'critical' : 'warning', gap: round2(t - v) };
}

/**
 * گزارش جامع پل شاخص‌های عملکردی (KPI) و کمیته‌های بیمارستانی به محورهای اعتباربخشی نسل ششم
 */
function getKpiCommitteeAccreditationReport(hospitalId, year) {
  const today = todayIso();
  const yr = String(year || '1405');

  // ۱) تحلیل تمام شاخص‌های فعال KPI و اتصال به ۱۸ محور نسل ششم
  const axisNodes = query(`SELECT code, title FROM accreditation_sections WHERE level_type = 'axis'`).rows;
  const axisTitles = {};
  axisNodes.forEach((a) => { axisTitles[a.code] = a.title; });

  const kpis = query(`
    SELECT id, code, title, category, linked_axis_code, target_value, higher_is_better,
           desirability, unit, safety_related, measure_interval
    FROM hospital_kpis
    WHERE hospital_id = ? AND COALESCE(is_active, 1) = 1
    ORDER BY safety_related DESC, linked_axis_code, title
  `, [hospitalId]).rows;

  const valRows = query(`
    SELECT kpi_id, jalali_year, jalali_month, value
    FROM bsc_monthly_values
    WHERE hospital_id = ? AND value IS NOT NULL
    ORDER BY kpi_id, jalali_year DESC, jalali_month DESC
  `, [hospitalId]).rows;

  const latestByKpi = {};
  const prevByKpi = {};
  for (const v of valRows) {
    if (!latestByKpi[v.kpi_id]) latestByKpi[v.kpi_id] = v;
    else if (!prevByKpi[v.kpi_id]) prevByKpi[v.kpi_id] = v;
  }

  let kpiOnTarget = 0;
  let kpiWarning = 0;
  let kpiCritical = 0;
  let kpiNoData = 0;
  const offTargetList = [];
  const kpiByAxis = {};

  for (const k of kpis) {
    const ax = k.linked_axis_code || 'الف-1';
    if (!kpiByAxis[ax]) {
      kpiByAxis[ax] = { axis_code: ax, axis_title: axisTitles[ax] || ax, total: 0, on_target: 0, off_target: 0, safety_off_target: 0 };
    }
    kpiByAxis[ax].total++;

    const latest = latestByKpi[k.id] || null;
    const prev = prevByKpi[k.id] || null;
    const ev = evaluateKpiTarget(k, latest ? latest.value : null);

    if (ev.status === 'on_target') {
      kpiOnTarget++;
      kpiByAxis[ax].on_target++;
    } else if (ev.status === 'no_data') {
      kpiNoData++;
    } else {
      if (ev.status === 'critical') kpiCritical++;
      else kpiWarning++;
      kpiByAxis[ax].off_target++;
      if (k.safety_related) kpiByAxis[ax].safety_off_target++;
      offTargetList.push({
        id: k.id,
        code: k.code,
        title: k.title,
        axis_code: ax,
        axis_title: axisTitles[ax] || ax,
        target_value: k.target_value,
        latest_value: latest ? round2(latest.value) : null,
        latest_period: latest ? `${latest.jalali_year}/${String(latest.jalali_month).padStart(2, '0')}` : null,
        prev_value: prev ? round2(prev.value) : null,
        unit: k.unit || '',
        desirability: k.desirability || (Number(k.higher_is_better) === 0 ? 'کاهنده' : 'افزاینده'),
        safety_related: !!k.safety_related,
        status: ev.status,
        gap: ev.gap,
      });
    }
  }

  offTargetList.sort((a, b) =>
    (b.safety_related ? 1 : 0) - (a.safety_related ? 1 : 0) ||
    (b.status === 'critical' ? 1 : 0) - (a.status === 'critical' ? 1 : 0) ||
    a.axis_code.localeCompare(b.axis_code, 'fa')
  );

  // ۲) تحلیل ۲۴ کمیته بیمارستانی، نظم برگزاری جلسات و مصوبات معوق
  const committees = query(`
    SELECT c.id, c.name, c.committee_type, c.meeting_frequency
    FROM committees c
    WHERE c.hospital_id = ?
    ORDER BY c.name
  `, [hospitalId]).rows;

  const allMinutes = query(`
    SELECT m.id, m.committee_id, m.meeting_date, m.decisions
    FROM committee_meeting_minutes m
    JOIN committees c ON c.id = m.committee_id
    WHERE c.hospital_id = ?
    ORDER BY m.meeting_date DESC
  `, [hospitalId]).rows;

  const minByComm = {};
  for (const m of allMinutes) {
    if (!minByComm[m.committee_id]) minByComm[m.committee_id] = [];
    minByComm[m.committee_id].push(m);
  }

  let commCompliant = 0;
  let commOverdue = 0;
  let commNeverHeld = 0;
  let totalResolutions = 0;
  let overdueResolutions = 0;
  const committeeItems = [];
  const overdueResolutionList = [];

  for (const c of committees) {
    const mins = minByComm[c.id] || [];
    const lastDate = mins.length ? String(mins[0].meeting_date || '').slice(0, 10) : null;
    const freq = String(c.meeting_frequency || 'فصلی');
    const maxDays = freq.includes('ماهانه') ? 35 : (freq.includes('هفتگی') ? 10 : 95);
    const daysSince = lastDate ? daysBetween(lastDate, today) : null;

    let cadenceStatus = 'compliant';
    if (!mins.length) {
      cadenceStatus = 'never_held';
      commNeverHeld++;
    } else if (daysSince !== null && daysSince > maxDays) {
      cadenceStatus = 'overdue';
      commOverdue++;
    } else {
      commCompliant++;
    }

    let cDecisions = 0;
    let cOverdueDec = 0;
    for (const m of mins.slice(0, 6)) {
      let arr = [];
      try { arr = JSON.parse(m.decisions || '[]'); } catch (e) { arr = []; }
      if (!Array.isArray(arr)) continue;
      for (const dec of arr) {
        cDecisions++;
        totalResolutions++;
        const done = dec && (dec.done === true || dec.status === 'done' || dec.status === 'انجام‌شده');
        const dl = dec && dec.deadline ? String(dec.deadline).slice(0, 10) : null;
        if (!done && dl && /^\d{4}-\d{2}-\d{2}$/.test(dl) && dl < today) {
          cOverdueDec++;
          overdueResolutions++;
          if (overdueResolutionList.length < 30) {
            overdueResolutionList.push({
              committee_id: c.id,
              committee_name: c.name,
              meeting_date: String(m.meeting_date || '').slice(0, 10),
              what: String(dec.what || dec.title || '').slice(0, 220),
              responsible: dec.responsible_name || 'دبیر کمیته',
              deadline: dl,
              days_overdue: daysBetween(dl, today),
            });
          }
        }
      }
    }

    const linkedAxes = COMMITTEE_AXIS_MAP[c.committee_type] || ['الف-1'];
    committeeItems.push({
      id: c.id,
      name: c.name,
      committee_type: c.committee_type,
      meeting_frequency: freq,
      linked_axes: linkedAxes,
      minutes_count: mins.length,
      last_meeting_date: lastDate,
      days_since_last: daysSince,
      cadence_status: cadenceStatus,
      decisions_count: cDecisions,
      overdue_decisions: cOverdueDec,
    });
  }

  const cOrder = { never_held: 1, overdue: 2, compliant: 3 };
  committeeItems.sort((a, b) => (cOrder[a.cadence_status] || 9) - (cOrder[b.cadence_status] || 9) || a.name.localeCompare(b.name, 'fa'));

  return {
    year: yr,
    as_of: today,
    kpi_summary: {
      total_active: kpis.length,
      on_target: kpiOnTarget,
      warning: kpiWarning,
      critical: kpiCritical,
      off_target_total: kpiWarning + kpiCritical,
      no_data: kpiNoData,
      compliance_pct: (kpis.length - kpiNoData) > 0 ? Math.round((kpiOnTarget / (kpis.length - kpiNoData)) * 100) : 0,
    },
    kpi_by_axis: Object.values(kpiByAxis).sort((a, b) => b.off_target - a.off_target || a.axis_code.localeCompare(b.axis_code, 'fa')),
    off_target_kpis: offTargetList,
    committee_summary: {
      total: committees.length,
      compliant: commCompliant,
      overdue: commOverdue,
      never_held: commNeverHeld,
      total_minutes: allMinutes.length,
      total_resolutions: totalResolutions,
      overdue_resolutions: overdueResolutions,
    },
    committees: committeeItems,
    overdue_resolutions: overdueResolutionList,
  };
}

/**
 * خواندن پروفایل خدمات تخصصی بیمارستان (تعیین هوشمند واحدهای غیرفعال برای not_applicable)
 */
function getServiceProfile(hospitalId, year) {
  const yr = String(year || '1405');
  let saved = {};
  try {
    const r = query('SELECT value FROM platform_settings WHERE key = ?', [`hospital_service_profile_${hospitalId}`]).rows[0];
    if (r && r.value) saved = JSON.parse(r.value) || {};
  } catch (e) { saved = {}; }

  const scope = gen6Scoring.getHospitalScope(hospitalId);

  // خواندن وضعیت واقعی سنجه‌های مشمول بسته‌ها از measure_status
  const allCodes = Array.from(new Set(SPECIALTY_SERVICE_PACKS.flatMap((p) => p.codes)));
  const ph = allCodes.map(() => '?').join(',');
  const statusRows = query(`
    SELECT m.code, COALESCE(ms.status, 'not_reviewed') AS status
    FROM accreditation_sections m
    LEFT JOIN measure_status ms
      ON ms.measure_id = m.id AND ms.hospital_id = ? AND CAST(ms.year AS TEXT) = ?
    WHERE m.level_type = 'measure' AND m.code IN (${ph})
  `, [hospitalId, yr, ...allCodes]).rows;
  const statusByCode = {};
  statusRows.forEach((r) => { statusByCode[r.code] = r.status; });

  const packs = SPECIALTY_SERVICE_PACKS.map((p) => {
    const naCount = p.codes.filter((c) => statusByCode[c] === 'not_applicable').length;
    let enabled;
    if (p.key === 'psychiatric') {
      enabled = saved.psychiatric !== undefined ? !!saved.psychiatric : (scope === 'psychiatric');
    } else if (saved[p.key] !== undefined) {
      enabled = !!saved[p.key];
    } else {
      enabled = naCount < p.codes.length;
    }
    return {
      key: p.key,
      title: p.title,
      axis: p.axis,
      measures_count: p.codes.length,
      na_count: naCount,
      enabled,
      codes: p.codes,
      na_reason: p.na_reason,
    };
  });

  return {
    year: yr,
    hospital_scope: scope,
    total_packs: packs.length,
    disabled_packs_count: packs.filter((p) => !p.enabled).length,
    excluded_measures_count: packs.filter((p) => !p.enabled).reduce((s, p) => s + p.measures_count, 0),
    packs,
  };
}

/**
 * اعمال یک‌کلیکی پروفایل خدمات مرکز روی سنجه‌های نسل ششم (تراکنشی + ثبت در تاریخچه)
 */
function applyServiceProfile(hospitalId, year, servicesMap, userId) {
  const yr = String(year || '1405');
  const current = getServiceProfile(hospitalId, yr);
  const nextSaved = {};
  current.packs.forEach((p) => {
    nextSaved[p.key] = Object.prototype.hasOwnProperty.call(servicesMap || {}, p.key)
      ? !!servicesMap[p.key]
      : p.enabled;
  });

  const now = new Date().toISOString();
  let markedNa = 0;
  let restoredActive = 0;

  const tx = db.transaction(() => {
    db.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)')
      .run(`hospital_service_profile_${hospitalId}`, JSON.stringify(nextSaved));

    // همگام‌سازی کلید قبلی hospital_scope برای بسته روان‌پزشکی
    db.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)')
      .run(`hospital_scope_${hospitalId}`, nextSaved.psychiatric ? 'psychiatric' : 'general');

    const getMeasure = db.prepare("SELECT id, code FROM accreditation_sections WHERE level_type = 'measure' AND code = ?");
    const getMs = db.prepare('SELECT id, status FROM measure_status WHERE hospital_id = ? AND measure_id = ? AND CAST(year AS TEXT) = ?');
    const updNa = db.prepare("UPDATE measure_status SET status = 'not_applicable', na_reason = ?, last_reviewed_by = ?, last_reviewed_at = ? WHERE id = ?");
    const insNa = db.prepare("INSERT INTO measure_status (id, hospital_id, measure_id, year, status, na_reason, last_reviewed_by, last_reviewed_at) VALUES (?, ?, ?, ?, 'not_applicable', ?, ?, ?)");
    const updRestore = db.prepare("UPDATE measure_status SET status = 'not_reviewed', na_reason = NULL, last_reviewed_by = ?, last_reviewed_at = ? WHERE id = ?");
    const insHist = db.prepare('INSERT INTO measure_status_history (id, measure_id, hospital_id, year, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');

    for (const pack of SPECIALTY_SERVICE_PACKS) {
      const isEnabled = !!nextSaved[pack.key];
      for (const code of pack.codes) {
        const m = getMeasure.get(code);
        if (!m) continue;
        const existing = getMs.get(hospitalId, m.id, yr);

        if (!isEnabled) {
          if (existing) {
            if (existing.status !== 'not_applicable') {
              updNa.run(pack.na_reason, userId || null, now, existing.id);
              try { insHist.run(uuid(), m.id, hospitalId, Number(yr) || 1405, existing.status, 'not_applicable', userId || null, pack.na_reason); } catch (e) {}
              markedNa++;
            }
          } else {
            insNa.run(uuid(), hospitalId, m.id, yr, pack.na_reason, userId || null, now);
            try { insHist.run(uuid(), m.id, hospitalId, Number(yr) || 1405, null, 'not_applicable', userId || null, pack.na_reason); } catch (e) {}
            markedNa++;
          }
        } else if (existing && existing.status === 'not_applicable') {
          updRestore.run(userId || null, now, existing.id);
          try { insHist.run(uuid(), m.id, hospitalId, Number(yr) || 1405, 'not_applicable', 'not_reviewed', userId || null, 'فعال‌سازی مجدد خدمت در پروفایل بیمارستان'); } catch (e) {}
          restoredActive++;
        }
      }
    }
  });
  tx();

  return {
    ok: true,
    marked_na: markedNa,
    restored_active: restoredActive,
    profile: getServiceProfile(hospitalId, yr),
    report: gen6Scoring.computeGen6Readiness(hospitalId, yr),
  };
}

module.exports = {
  SPECIALTY_SERVICE_PACKS,
  getKpiCommitteeAccreditationReport,
  getServiceProfile,
  applyServiceProfile,
};
