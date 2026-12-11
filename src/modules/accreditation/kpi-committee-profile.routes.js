/**
 * Accreditation Phase 8 Routes:
 * - KPI & Hospital Committees bridge to Gen 6 axes/measures
 * - Smart Hospital Service Profile (14 specialty units -> auditable not_applicable)
 */
'use strict';

const express = require('express');
const router = express.Router();
const common = require('../common');
const {
  authRequired, requireAnyPermission, hospitalScope, statusYear, logAction,
} = common;

const bridge = require('../../services/kpi-committee-bridge');

const VIEW_PERMS = ['view_accreditation_full_tree', 'edit_measure_status', 'view_measure_status_readonly', 'view_all_dashboards', 'view_indicators', 'view_committee_minutes'];
const EDIT_PERMS = ['manage_documents', 'edit_measure_status', 'approve_measure_status', 'manage_hospital_settings'];

router.get('/accreditation/kpi-committee-bridge', authRequired,
  requireAnyPermission(...VIEW_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    res.json(bridge.getKpiCommitteeAccreditationReport(req.hospitalId, yr));
  } catch (err) {
    console.error('[KpiCommitteeBridge]', err);
    res.status(500).json({ error: 'خطا در تحلیل شاخص‌ها و کمیته‌ها' });
  }
});

router.get('/accreditation/service-profile', authRequired,
  requireAnyPermission(...VIEW_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    res.json(bridge.getServiceProfile(req.hospitalId, yr));
  } catch (err) {
    console.error('[ServiceProfileGet]', err);
    res.status(500).json({ error: 'خطا در دریافت پروفایل خدمات بیمارستان' });
  }
});

router.put('/accreditation/service-profile', authRequired,
  requireAnyPermission(...EDIT_PERMS), hospitalScope, async (req, res) => {
  try {
    const yr = statusYear(req);
    const services = (req.body && typeof req.body.services === 'object') ? req.body.services : {};
    const result = bridge.applyServiceProfile(req.hospitalId, yr, services, req.user?.id);
    await logAction({
      hospitalId: req.hospitalId,
      userId: (req.previewAdmin && req.previewAdmin.id) || req.user?.id,
      action: 'hospital_service_profile_updated',
      entityType: 'platform_settings',
      details: { marked_na: result.marked_na, restored_active: result.restored_active, disabled_packs: result.profile.disabled_packs_count },
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (err) {
    console.error('[ServiceProfilePut]', err);
    res.status(500).json({ error: 'خطا در ذخیره پروفایل خدمات بیمارستان' });
  }
});

module.exports = router;
