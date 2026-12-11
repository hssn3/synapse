'use strict';

/**
 * موتور رسمی امتیازدهی وزنی و درجه‌بندی اعتباربخشی نسل ششم (ویرایش ششم)
 * - اعمال ضرایب وزنی سنجه (weight_multiplier: 1 / 1.5 / 2) × ضریب سطح (level_weights)
 * - حذف سنجه‌های غیرقابل ارزیابی (not_applicable) از مخرج کسر
 * - محاسبه درصد وزنی کل، ۳ فصل (الف، ب، ج)، ۱۸ محور و ۱۲۱ سنجه ایمنی بیمار
 * - ارزیابی دقیق درجه پیش‌بینی‌شده طبق جدول gen6_rankings (حداقل کل + ایمنی بیمار + کف محورها)
 * - تفکیک بیمارستان عمومی از روان‌پزشکی (۱۷ سنجه اختصاصی روان‌پزشکی)
 */

const { query } = require('../config/database-sqlite');
const { uuid } = require('../utils/db');
const scoringWeights = require('../../database/seed-scoring-weights');

const PSYCHIATRIC_CODES = [
  'ب-1-10-1', 'ب-1-10-2', 'ب-1-10-3', 'ب-1-10-4', 'ب-1-10-5',
  'ج-1-5-7', 'ج-1-5-8', 'ج-1-5-9', 'ج-1-5-10', 'ج-1-5-11', 'ج-1-5-12',
  'ج-1-5-13', 'ج-1-5-14', 'ج-1-5-15', 'ج-1-5-16', 'ج-1-5-17', 'ج-1-5-18',
];
const PSYCHIATRIC_SET = new Set(PSYCHIATRIC_CODES);
const PSYCHIATRIC_NA_REASON = 'تخصصی مراکز روان‌پزشکی — غیرمرتبط با بیمارستان عمومی';

function getHospitalScope(hospitalId) {
  try {
    const r = query('SELECT value FROM platform_settings WHERE key = ?', [`hospital_scope_${hospitalId}`]).rows[0];
    if (r && (r.value === 'psychiatric' || r.value === 'general')) return r.value;
  } catch (e) {}
  return 'general';
}

function setHospitalScope(hospitalId, scope, year, userId) {
  const yr = String(year);
  const clean = scope === 'psychiatric' ? 'psychiatric' : 'general';
  query('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)', [`hospital_scope_${hospitalId}`, clean]);

  const placeholders = PSYCHIATRIC_CODES.map(() => '?').join(',');
  const measures = query(
    `SELECT id, code FROM accreditation_sections WHERE level_type = 'measure' AND code IN (${placeholders})`,
    PSYCHIATRIC_CODES
  ).rows;

  let updated = 0;
  for (const m of measures) {
    const existing = query(
      'SELECT id, status, na_reason FROM measure_status WHERE hospital_id = ? AND measure_id = ? AND CAST(year AS TEXT) = ?',
      [hospitalId, m.id, yr]
    ).rows[0];

    if (clean === 'general') {
      if (existing) {
        query(
          `UPDATE measure_status SET status = 'not_applicable', na_reason = ?, last_reviewed_by = ?, last_reviewed_at = datetime('now') WHERE id = ?`,
          [PSYCHIATRIC_NA_REASON, userId || null, existing.id]
        );
      } else {
        query(
          `INSERT INTO measure_status (id, hospital_id, measure_id, year, status, na_reason, last_reviewed_by, last_reviewed_at)
           VALUES (?, ?, ?, ?, 'not_applicable', ?, ?, datetime('now'))`,
          [uuid(), hospitalId, m.id, yr, PSYCHIATRIC_NA_REASON, userId || null]
        );
      }
      updated++;
    } else if (existing && existing.status === 'not_applicable') {
      query(
        `UPDATE measure_status SET status = 'not_reviewed', na_reason = NULL, last_reviewed_by = ?, last_reviewed_at = datetime('now') WHERE id = ?`,
        [userId || null, existing.id]
      );
      updated++;
    }
  }
  return { scope: clean, updated };
}

function statusScoreFactor(status) {
  if (status === 'full_compliant') return 1;
  if (status === 'partial') return 0.5;
  return 0;
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function parseAxisFloorFromCondition(rankCode, condText) {
  if (rankCode === 'excellent') return 80;
  if (rankCode === 'superior') return 70;
  const m = String(condText || '').match(/کمتر\s*از\s*([۰-۹0-9]+)/);
  if (m) {
    const digits = m[1].replace(/[۰-۹]/g, (d) => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]);
    return Number(digits) || 0;
  }
  return 0;
}

function computeGen6Readiness(hospitalId, year) {
  const yr = String(year);
  const levelWeights = scoringWeights.read();
  const scope = getHospitalScope(hospitalId);

  const nodes = query(
    `SELECT id, code, level_type, parent_id, title, sort_order
     FROM accreditation_sections
     WHERE level_type IN ('section', 'axis', 'standard')`
  ).rows;

  const sectionByCode = {};
  const axisByCode = {};
  for (const n of nodes) {
    if (n.level_type === 'section') sectionByCode[n.code] = n;
    if (n.level_type === 'axis') axisByCode[n.code] = n;
  }

  const measures = query(
    `SELECT
       m.id, m.code, m.parent_id, m.title, m.statement,
       m.measure_level, m.weight_multiplier, m.patient_safety_flag, m.responsible_role,
       COALESCE(ms.status, 'not_reviewed') AS status,
       ms.internal_status, ms.external_status, ms.na_reason
     FROM accreditation_sections m
     LEFT JOIN measure_status ms ON ms.measure_id = m.id AND ms.hospital_id = ? AND CAST(ms.year AS TEXT) = ?
     WHERE m.level_type = 'measure'
     ORDER BY m.sort_order, m.code`,
    [hospitalId, yr]
  ).rows;

  const overall = {
    full_compliant: 0,
    partial: 0,
    non_compliant: 0,
    not_reviewed: 0,
    not_applicable: 0,
    total: 0,
    total_all: measures.length,
    psychiatric_excluded_count: 0,
  };

  let earnedWeight = 0;
  let totalWeight = 0;
  let rawEarned = 0;

  const safety = {
    total: 0,
    full_compliant: 0,
    partial: 0,
    non_compliant: 0,
    not_reviewed: 0,
    not_applicable: 0,
    earned_weight: 0,
    total_weight: 0,
    critical_list: [],
  };

  const levelBreakdown = {
    1: { level: 1, label: 'سطح ۱ (پایه)', total: 0, full: 0, partial: 0, non: 0, earned_w: 0, total_w: 0 },
    2: { level: 2, label: 'سطح ۲ (توسعه‌ای)', total: 0, full: 0, partial: 0, non: 0, earned_w: 0, total_w: 0 },
    3: { level: 3, label: 'سطح ۳ (تعالی)', total: 0, full: 0, partial: 0, non: 0, earned_w: 0, total_w: 0 },
  };

  const sectionBuckets = {};
  const axisBuckets = {};

  for (const m of measures) {
    const st = m.status || 'not_reviewed';
    const isPsych = PSYCHIATRIC_SET.has(m.code);

    if (st === 'full_compliant') overall.full_compliant++;
    else if (st === 'partial') overall.partial++;
    else if (st === 'non_compliant') overall.non_compliant++;
    else if (st === 'not_applicable') {
      overall.not_applicable++;
      if (isPsych) overall.psychiatric_excluded_count++;
    } else {
      overall.not_reviewed++;
    }

    const parts = String(m.code || '').split('-');
    const secCode = parts[0] || 'الف';
    const axCode = parts.length >= 2 ? `${parts[0]}-${parts[1]}` : secCode;

    if (!sectionBuckets[secCode]) {
      const sNode = sectionByCode[secCode];
      sectionBuckets[secCode] = {
        code: secCode,
        title: (sNode && sNode.title) || secCode,
        sort_order: (sNode && sNode.sort_order) || 99,
        total: 0, full_compliant: 0, partial: 0, non_compliant: 0, not_reviewed: 0, not_applicable: 0,
        earned_weight: 0, total_weight: 0,
      };
    }
    if (!axisBuckets[axCode]) {
      const aNode = axisByCode[axCode];
      axisBuckets[axCode] = {
        code: axCode,
        section_code: secCode,
        title: (aNode && aNode.title) || axCode,
        sort_order: (aNode && aNode.sort_order) || 99,
        total: 0, full_compliant: 0, partial: 0, non_compliant: 0, not_reviewed: 0, not_applicable: 0,
        safety_total: 0, safety_gaps: 0,
        earned_weight: 0, total_weight: 0,
      };
    }

    const sb = sectionBuckets[secCode];
    const ab = axisBuckets[axCode];

    if (st === 'not_applicable') {
      sb.not_applicable++;
      ab.not_applicable++;
      if (m.patient_safety_flag) safety.not_applicable++;
      continue;
    }

    overall.total++;
    const baseW = Number(m.weight_multiplier) > 0 ? Number(m.weight_multiplier) : 1;
    const lvl = [1, 2, 3].includes(Number(m.measure_level)) ? Number(m.measure_level) : 1;
    const lvlW = Number(levelWeights[lvl]) > 0 ? Number(levelWeights[lvl]) : 1;
    const w = baseW * lvlW;
    const factor = statusScoreFactor(st);

    earnedWeight += w * factor;
    totalWeight += w;
    rawEarned += factor;

    sb.total++;
    sb.total_weight += w;
    sb.earned_weight += w * factor;
    if (st === 'full_compliant') sb.full_compliant++;
    else if (st === 'partial') sb.partial++;
    else if (st === 'non_compliant') sb.non_compliant++;
    else sb.not_reviewed++;

    ab.total++;
    ab.total_weight += w;
    ab.earned_weight += w * factor;
    if (st === 'full_compliant') ab.full_compliant++;
    else if (st === 'partial') ab.partial++;
    else if (st === 'non_compliant') ab.non_compliant++;
    else ab.not_reviewed++;

    const lb = levelBreakdown[lvl];
    lb.total++;
    lb.total_w += w;
    lb.earned_w += w * factor;
    if (st === 'full_compliant') lb.full++;
    else if (st === 'partial') lb.partial++;
    else lb.non++;

    if (m.patient_safety_flag) {
      safety.total++;
      safety.total_weight += w;
      safety.earned_weight += w * factor;
      ab.safety_total++;
      if (st === 'full_compliant') safety.full_compliant++;
      else if (st === 'partial') {
        safety.partial++;
        ab.safety_gaps++;
      } else if (st === 'non_compliant') {
        safety.non_compliant++;
        ab.safety_gaps++;
        safety.critical_list.push({
          id: m.id,
          code: m.code,
          statement: m.statement || m.title,
          axis_code: axCode,
          axis_title: ab.title,
          weight: baseW,
          level: lvl,
          status: st,
          responsible_role: m.responsible_role,
        });
      } else {
        safety.not_reviewed++;
        ab.safety_gaps++;
      }
    }
  }

  const weightedPct = totalWeight > 0 ? round1((earnedWeight / totalWeight) * 100) : 0;
  const unweightedPct = overall.total > 0 ? round1((rawEarned / overall.total) * 100) : 0;
  const safetyWeightedPct = safety.total_weight > 0 ? round1((safety.earned_weight / safety.total_weight) * 100) : 0;

  const sections = Object.values(sectionBuckets)
    .map((s) => ({
      ...s,
      weighted_pct: s.total_weight > 0 ? round1((s.earned_weight / s.total_weight) * 100) : 0,
      earned_weight: round1(s.earned_weight),
      total_weight: round1(s.total_weight),
    }))
    .sort((a, b) => a.sort_order - b.sort_order);

  const axes = Object.values(axisBuckets)
    .map((a) => ({
      ...a,
      weighted_pct: a.total_weight > 0 ? round1((a.earned_weight / a.total_weight) * 100) : 0,
      earned_weight: round1(a.earned_weight),
      total_weight: round1(a.total_weight),
    }))
    .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code, 'fa'));

  const applicableAxes = axes.filter((a) => a.total > 0);
  const minAxisPct = applicableAxes.length ? Math.min(...applicableAxes.map((a) => a.weighted_pct)) : 0;

  const rankings = query('SELECT * FROM gen6_rankings ORDER BY min_total_percent DESC').rows.map((r) => {
    const code = r.rank_code || r.code || r.id;
    const cond = r.special_conditions || r.extra_requirement || '';
    return {
      code,
      title_fa: r.rank_title_fa || r.title_fa || code,
      min_total_percent: Number(r.min_total_percent || 0),
      min_safety_percent: Number(r.min_safety_percent || 0),
      min_axis_percent: parseAxisFloorFromCondition(code, cond),
      special_conditions: cond,
    };
  });

  let predictedRank = {
    code: 'conditional',
    title_fa: 'مشروط / نیازمند ارتقا',
    min_total_percent: 0,
    min_safety_percent: 0,
    min_axis_percent: 0,
    special_conditions: 'ارتقای محورهای بحرانی و سنجه‌های ایمنی بیمار',
  };
  let predictedIdx = rankings.length;

  for (let i = 0; i < rankings.length; i++) {
    const r = rankings[i];
    const meetsTotal = weightedPct >= r.min_total_percent;
    const meetsSafety = safetyWeightedPct >= r.min_safety_percent;
    const meetsAxisFloor = r.min_axis_percent <= 0 || minAxisPct >= r.min_axis_percent;
    if (meetsTotal && meetsSafety && meetsAxisFloor) {
      predictedRank = r;
      predictedIdx = i;
      break;
    }
  }

  let nextRank = null;
  let scoreGapToNext = 0;
  let safetyGapToNext = 0;
  let blockingAxes = [];

  if (predictedIdx > 0 && rankings.length > 0) {
    nextRank = rankings[predictedIdx - 1];
    scoreGapToNext = Math.max(0, round1(nextRank.min_total_percent - weightedPct));
    safetyGapToNext = Math.max(0, round1(nextRank.min_safety_percent - safetyWeightedPct));
    if (nextRank.min_axis_percent > 0) {
      blockingAxes = applicableAxes
        .filter((a) => a.weighted_pct < nextRank.min_axis_percent)
        .sort((a, b) => a.weighted_pct - b.weighted_pct)
        .map((a) => ({
          code: a.code,
          title: a.title,
          weighted_pct: a.weighted_pct,
          required_pct: nextRank.min_axis_percent,
          gap_pct: round1(nextRank.min_axis_percent - a.weighted_pct),
          non_compliant: a.non_compliant,
          safety_gaps: a.safety_gaps,
        }));
    }
  }

  const criticalAxes = [...applicableAxes]
    .sort((a, b) => a.weighted_pct - b.weighted_pct)
    .slice(0, 5);

  const levels = [1, 2, 3].map((k) => {
    const l = levelBreakdown[k];
    return {
      level: l.level,
      label: l.label,
      total: l.total,
      full_compliant: l.full,
      partial: l.partial,
      non_compliant: l.non,
      weighted_pct: l.total_w > 0 ? round1((l.earned_w / l.total_w) * 100) : 0,
    };
  });

  safety.critical_list.sort((a, b) => b.weight - a.weight || a.code.localeCompare(b.code, 'fa'));

  return {
    edition: 6,
    year: yr,
    hospital_scope: scope,
    level_weights: levelWeights,
    overall,
    scoring: {
      weighted_pct: weightedPct,
      unweighted_pct: unweightedPct,
      earned_weight: round1(earnedWeight),
      total_weight: round1(totalWeight),
      min_axis_pct: round1(minAxisPct),
    },
    predicted_rank: predictedRank,
    next_rank: nextRank,
    score_gap_to_next: scoreGapToNext,
    safety_gap_to_next: safetyGapToNext,
    blocking_axes: blockingAxes,
    rankings,
    sections,
    axes,
    critical_axes: criticalAxes,
    levels,
    patient_safety: {
      total: safety.total,
      full_compliant: safety.full_compliant,
      partial: safety.partial,
      non_compliant: safety.non_compliant,
      not_reviewed: safety.not_reviewed,
      not_applicable: safety.not_applicable,
      weighted_pct: safetyWeightedPct,
      critical_count: safety.critical_list.length,
      critical_list: safety.critical_list.slice(0, 15),
    },
  };
}

module.exports = {
  PSYCHIATRIC_CODES,
  getHospitalScope,
  setHospitalScope,
  computeGen6Readiness,
};
