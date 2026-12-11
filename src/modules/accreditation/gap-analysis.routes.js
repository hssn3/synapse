/**
 * Accreditation Gap Analysis & Auto-CAPA Routes (Phase 6)
 * Part of Modular Monolith (Clean Architecture) — Project 313
 */
const express = require('express');
const router = express.Router();
const common = require('../common');
const {
  authRequired, requirePermission, requireAnyPermission,
  hospitalScope, safeYear, todayJalali, logAction, statusYear,
} = common;

const gapAnalysis = require('../../services/gap-analysis');
const GAP_VIEW_PERMS = ['view_accreditation_full_tree', 'view_measure_status_readonly', 'edit_measure_status', 'view_all_dashboards'];

router.get('/gap-analysis', authRequired, hospitalScope, requireAnyPermission(...GAP_VIEW_PERMS), (req, res) => {
  try {
    const year = safeYear(req.query.year) || statusYear(req) || String(todayJalali().jy);
    const scoreMode = String(req.query.mode || 'self');
    const analysis = gapAnalysis.analyzeGaps(req.hospitalId, year, { score_mode: scoreMode });
    res.json(analysis);
  } catch (err) {
    console.error('[GapAnalysis]', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

router.get('/gap-analysis/report', authRequired, hospitalScope, requireAnyPermission(...GAP_VIEW_PERMS), (req, res) => {
  try {
    const year = safeYear(req.query.year) || statusYear(req) || String(todayJalali().jy);
    const scoreMode = String(req.query.mode || 'self');
    const report = gapAnalysis.priorityReport(req.hospitalId, year, { score_mode: scoreMode });
    res.json(report);
  } catch (err) {
    console.error('[GapAnalysis] Report', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

router.get('/gap-analysis/trends', authRequired, hospitalScope, requireAnyPermission(...GAP_VIEW_PERMS), (req, res) => {
  try {
    const endYear = Number(safeYear(req.query.endYear) || todayJalali().jy);
    const startYear = Number(safeYear(req.query.startYear) || (endYear - 2));
    const trends = gapAnalysis.analyzeTrends(req.hospitalId, startYear, endYear);
    res.json({ trends });
  } catch (err) {
    console.error('[GapAnalysis] Trends', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

router.get('/gap-analysis/history', authRequired, hospitalScope, requireAnyPermission(...GAP_VIEW_PERMS), (req, res) => {
  try {
    const reports = gapAnalysis.listSavedReports(req.hospitalId, req.query.limit || 15);
    res.json({ reports });
  } catch (err) {
    console.error('[GapAnalysis] History', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

router.post('/gap-analysis/save', authRequired, hospitalScope, requirePermission('edit_measure_status'), async (req, res) => {
  try {
    const year = safeYear(req.body?.year) || statusYear(req) || String(todayJalali().jy);
    const result = gapAnalysis.saveAnalysis(req.hospitalId, year, req.user.id);
    await logAction({
      hospitalId: req.hospitalId,
      userId: (req.previewAdmin && req.previewAdmin.id) || req.user.id,
      action: 'gap_analysis_saved',
      entityType: 'gap_analysis_reports',
      entityId: result.id,
      details: { year, readiness_rate: result.readiness_rate, gaps: result.analysis.gaps.length },
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (err) {
    console.error('[GapAnalysis] Save', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

// Phase 6: تبدیل تک‌کلیکی یا گروهی سنجه‌های دارای شکاف به اقدام اصلاحی (CAPA)
router.post('/gap-analysis/create-capa', authRequired, hospitalScope, requirePermission('edit_measure_status'), async (req, res) => {
  try {
    const b = req.body || {};
    const year = safeYear(b.year) || statusYear(req) || String(todayJalali().jy);
    const result = gapAnalysis.createCapaFromGaps(req.hospitalId, year, req.user.id, {
      mode: b.mode || 'selected',
      measure_ids: Array.isArray(b.measure_ids) ? b.measure_ids : undefined,
      limit: b.limit,
      skip_existing_open: b.skip_existing_open !== false,
    });
    if (result.created_count > 0) {
      await logAction({
        hospitalId: req.hospitalId,
        userId: (req.previewAdmin && req.previewAdmin.id) || req.user.id,
        action: 'gap_analysis_auto_capa',
        entityType: 'measure_corrective_actions',
        entityId: result.created[0].id,
        details: { mode: b.mode || 'selected', created_count: result.created_count, skipped: result.skipped_existing },
        ipAddress: req.ip,
      });
    }
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    console.error('[GapAnalysis] CreateCAPA', err);
    res.status(500).json({ error: 'خطا در ایجاد اقدام اصلاحی از شکاف‌ها' });
  }
});

module.exports = router;
