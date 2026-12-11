/**
 * Accreditation Phase 7 Routes:
 * - Live operational signals for the 121 patient-safety measures (★)
 * - Controlled document (Policy / SOP / Instruction) review expiry & 1-click renewal
 */
'use strict';

const express = require('express');
const router = express.Router();
const common = require('../common');
const {
  authRequired, requireAnyPermission, hospitalScope, statusYear, logAction,
} = common;

const safetySignals = require('../../services/safety-signals');

const VIEW_PERMS = ['view_accreditation_full_tree', 'edit_measure_status', 'view_measure_status_readonly', 'view_all_dashboards', 'view_documents'];
const DOC_EDIT_PERMS = ['manage_documents', 'approve_measure_status', 'edit_measure_status'];

router.get('/accreditation/safety-signals', authRequired,
  requireAnyPermission(...VIEW_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const report = safetySignals.computeSafetySignalsReport(req.hospitalId, yr);
    res.json(report);
  } catch (err) {
    console.error('[SafetySignals]', err);
    res.status(500).json({ error: 'خطا در محاسبه شواهد زنده ایمنی بیمار' });
  }
});

router.get('/accreditation/sop-review-health', authRequired,
  requireAnyPermission(...VIEW_PERMS), hospitalScope, (req, res) => {
  try {
    const health = safetySignals.getSopReviewHealth(req.hospitalId);
    res.json(health);
  } catch (err) {
    console.error('[SopReviewHealth]', err);
    res.status(500).json({ error: 'خطا در پایش تاریخ بازنگری اسناد' });
  }
});

router.post('/accreditation/sop-review-health/renew/:docId', authRequired,
  requireAnyPermission(...DOC_EDIT_PERMS), hospitalScope, async (req, res) => {
  try {
    const updated = safetySignals.renewDocumentReview(req.hospitalId, req.params.docId, req.user?.id, req.body || {});
    if (!updated) return res.status(404).json({ error: 'سند کنترل‌شده یافت نشد' });
    await logAction({
      hospitalId: req.hospitalId,
      userId: (req.previewAdmin && req.previewAdmin.id) || req.user?.id,
      action: 'sop_review_renewed',
      entityType: 'controlled_documents',
      entityId: updated.id,
      details: { doc_code: updated.doc_code, review_date: updated.review_date, revision_no: updated.revision_no },
      ipAddress: req.ip,
    });
    res.json({ ok: true, document: updated, health: safetySignals.getSopReviewHealth(req.hospitalId) });
  } catch (err) {
    console.error('[SopRenew]', err);
    res.status(500).json({ error: 'خطا در ثبت بازنگری سند' });
  }
});

router.post('/accreditation/sop-review-health/schedule-missing', authRequired,
  requireAnyPermission(...DOC_EDIT_PERMS), hospitalScope, async (req, res) => {
  try {
    const result = safetySignals.scheduleMissingDocumentReviews(req.hospitalId, req.user?.id);
    if (result.updated_count > 0) {
      await logAction({
        hospitalId: req.hospitalId,
        userId: (req.previewAdmin && req.previewAdmin.id) || req.user?.id,
        action: 'sop_batch_review_scheduled',
        entityType: 'controlled_documents',
        details: result,
        ipAddress: req.ip,
      });
    }
    res.json({ ok: true, ...result, health: safetySignals.getSopReviewHealth(req.hospitalId) });
  } catch (err) {
    console.error('[SopScheduleMissing]', err);
    res.status(500).json({ error: 'خطا در زمان‌بندی خودکار اسناد' });
  }
});

module.exports = router;
