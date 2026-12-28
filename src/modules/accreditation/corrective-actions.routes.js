/**
 * Accreditation Corrective Actions Routes
 * Part of Modular Monolith (Clean Architecture) — Project 313
 */
const express = require('express');
const router = express.Router();
const common = require('../common');
const {
  query, db, authRequired, requirePermission, requireAnyPermission,
  hospitalScope, requireFeature, scopeFor, axisCodeOf, measureAllowed,
  jalaliYearRange, jalaliMonthRange, safeYear, toGregorian, toJalali,
  todayJalali, JMONTHS, tehranNow, tehranTodayStr, TEHRAN_OFFSET_MS,
  logAction, uuid, parseJSON, safeArray, buildTrackingCode,
  bcrypt, config,
  applyYearFilter, loadOverrides, evaluatePolicy,
  upload, uploadSingle, uploadMultiple, compressImage,
  path, fs, RULE_TYPES, RULE_TYPE_FA, reminderItemsFor,
  timelineFor, dismissMilestone, snoozeMilestone, setMilestoneState,
  assistantNext, assistantReview, periodProgress,
  getSmartDecisions, myWork, assistantChat,
  extractText, classifyDocument, extractFlowchart,
  crudNormalize,
  crudHasUpdatedAt,
  TIME_RE,
  DATE_RE,
  statusYear,
  codeCmp,
  sortTree,
  canAssignRole,
  hasPerm,
  normFa,
  matchFa,
  truthy,
  MER_EVAL_STATUSES,
  merValidate,
  merInsert,
  originalName,
  storeUploadedFile,
  sendStoredFile,
  LIB_CATEGORIES,
  libSectionId,
  getChecklist,
  saveChecklistMeasurers,
  chkMeasurers,
  itemHasSubmissions,
  BSC_PERSPECTIVES,
  JMONTHS_FA,
  matchPerspective,
  currentJalaliYear,
  bscYear,
  bscData,
  IND_ASPECTS,
  IND_TYPES,
  IND_INTERVALS,
  IND_DESIRABILITY,
  IND_VALUE_STATUS,
  IND_TEXT_FIELDS,
  IND_NUM_FIELDS,
  IND_FLAG_FIELDS,
  indBody,
  nrsCanManage,
  nrsCanView,
  headNurseWardsOf,
  hnAccessWard,
  hnHeadPresentToday,
  SHIFT_STAFF_ORDER,
  SHIFT_STAFF_ORDER_W,
  SHIFT_SETTINGS_DEFAULT,
  shiftCellHours,
  daysInJalaliMonth,
  shiftAccessUnit,
  getWardShiftSettings,
  parseHolidays,
  docCodes,
  signatureImageFor,
  resolveRecipient,
  nrsUserOrNull,
  FMEA_STATUSES,
  fmeaBody,
  fmeaInsert,
  CL_ANSWER_VALUES,
  CL_ANSWER_LABELS,
  CL_NONCONFORMITY,
  isNonConformity,
  indJudge,
  indRow
} = common;

// Helper to bind mountCrud to this module router
const mountCrud = (prefix, ...args) => common.mountCrud(router, prefix, ...args);


/* ---------- چرخه‌ی عدم انطباق و اقدام اصلاحی روی سنجه ----------
 * سند مرجع (بخش ۹): سنجه → عدم انطباق → علت → اقدام اصلاحی → مسئول/مهلت
 * → پیشرفت → مدرک → راستی‌آزمایی → تأیید/رد → بستن. جدولش در
 * database/seed-corrective-actions.js است.
 *
 * مجوزها همان‌هایی است که خودِ سنجه دارد: edit_measure_status برای ساخت و
 * پیشبردِ اقدام (کسی که سنجه را پر می‌کند)، approve_measure_status برای
 * راستی‌آزمایی/تأیید/رد/بستن (همان نقش‌هایی که نمره‌ی داخلی/بیرونی می‌دهند).
 * دو مجوزِ تازه ساخته نشد چون این دقیقاً همان تفکیکِ نقشی است که سنجه از قبل
 * دارد؛ مجوزِ سوم یعنی دو منبع حقیقت برای یک مرز.
 */
const MCA_STATUSES = ['جدید', 'در حال بررسی', 'اقدام تعریف‌شده', 'در حال اجرا',
  'در انتظار راستی‌آزمایی', 'ردشده', 'تأییدشده', 'بسته‌شده'];
const MCA_PRIORITIES = ['پایین', 'متوسط', 'بالا', 'بحرانی'];
// وضعیتی که فقط با approve_measure_status قابل رسیدن است — راستی‌آزمایی و
// بستن، دقیقاً طبق قاعده‌ی سند: «بازگشت از تأیید فقط با مجوز و دلیل».
const MCA_REVIEWER_ONLY = new Set(['تأییدشده', 'ردشده', 'بسته‌شده']);
// گذارهای مجاز — کوتاه‌مدارِ خارج از این نقشه رد می‌شود، نه با یک متنِ عمومی
// «وضعیت نامعتبر». ردشده می‌تواند به «در حال اجرا» برگردد تا اصلاح شود.
const MCA_TRANSITIONS = {
  'جدید': ['در حال بررسی'],
  'در حال بررسی': ['اقدام تعریف‌شده'],
  'اقدام تعریف‌شده': ['در حال اجرا'],
  'در حال اجرا': ['در انتظار راستی‌آزمایی'],
  'در انتظار راستی‌آزمایی': ['تأییدشده', 'ردشده'],
  'ردشده': ['در حال اجرا'],
  'تأییدشده': ['بسته‌شده'],
  'بسته‌شده': [],
};

function mcaMeasureScoped(req, measureId) {
  const m = query('SELECT id, code FROM accreditation_sections WHERE id = ?', [measureId]).rows[0];
  if (!m) return null;
  const scope = scopeFor(req.user.role_code, req.user.permissions);
  if (!measureAllowed(scope, m, loadOverrides(req.user.id))) return false;
  return m;
}

router.get('/accreditation/measures/:measureId/corrective-actions', authRequired,
  requireAnyPermission('edit_measure_status', 'approve_measure_status', 'view_accreditation_full_tree'),
  hospitalScope, (req, res) => {
    try {
      const m = mcaMeasureScoped(req, req.params.measureId);
      if (m === null) return res.status(404).json({ error: 'سنجه یافت نشد' });
      if (m === false) return res.status(403).json({ error: 'این سنجه خارج از دامنه دسترسی شماست' });
      const rows = query(
        `SELECT a.*, u.full_name AS responsible_name, v.full_name AS verifier_name
         FROM measure_corrective_actions a
         LEFT JOIN users u ON u.id = a.responsible_user_id
         LEFT JOIN users v ON v.id = a.verifier_user_id
         WHERE a.hospital_id = ? AND a.measure_id = ? ORDER BY a.created_at DESC`,
        [req.hospitalId, req.params.measureId]).rows;
      res.json({ actions: rows });
    } catch (err) { console.error('[CorrectiveActions/list]', err); res.status(500).json({ error: 'خطای سرور' }); }
  });

router.post('/accreditation/measures/:measureId/corrective-actions', authRequired,
  requirePermission('edit_measure_status'), hospitalScope, async (req, res) => {
    try {
      const m = mcaMeasureScoped(req, req.params.measureId);
      if (m === null) return res.status(404).json({ error: 'سنجه یافت نشد' });
      if (m === false) return res.status(403).json({ error: 'این سنجه خارج از دامنه دسترسی شماست' });
      const b = req.body || {};
      const title = String(b.title || '').trim();
      if (!title) return res.status(400).json({ error: 'عنوانِ عدم انطباق الزامی است' });
      const priority = MCA_PRIORITIES.includes(b.priority) ? b.priority : 'متوسط';
      if (b.responsible_user_id) {
        const u = query('SELECT id FROM users WHERE id = ? AND hospital_id = ?',
          [b.responsible_user_id, req.hospitalId]).rows[0];
        if (!u) return res.status(400).json({ error: 'مسئولِ انتخاب‌شده نامعتبر است' });
      }
      const year = statusYear(req);
      const id = uuid();
      query(`INSERT INTO measure_corrective_actions
               (id, hospital_id, measure_id, year, title, description, root_cause, action_text,
                responsible_user_id, department, priority, start_date, due_date, status, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'جدید', ?)`,
        [id, req.hospitalId, req.params.measureId, year, title.slice(0, 255),
          b.description || null, b.root_cause || null, b.action_text || null,
          b.responsible_user_id || null, b.department || null, priority,
          b.start_date || null, b.due_date || null, req.user.id]);
      query(`INSERT INTO measure_corrective_action_history (id, action_id, from_status, to_status, changed_by)
             VALUES (?, ?, NULL, 'جدید', ?)`, [uuid(), id, req.user.id]);
      await logAction({ hospitalId: req.hospitalId, userId: (req.previewAdmin && req.previewAdmin.id) || req.user.id, action: 'measure_nonconformity_open',
        entityType: 'measure_corrective_actions', entityId: id, details: `${m.code} — ${title}` });
      res.status(201).json({ id, status: 'created' });
    } catch (err) { console.error('[CorrectiveActions/create]', err); res.status(500).json({ error: 'خطای سرور' }); }
  });

// null = رکورد نیست، false = رکورد هست ولی سنجه‌اش خارج از دامنه‌ی نقشِ کاربر است
function mcaOwn(req, id) {
  const row = query('SELECT a.*, m.code, m.id AS m_id FROM measure_corrective_actions a JOIN accreditation_sections m ON m.id = a.measure_id WHERE a.id = ? AND a.hospital_id = ?',
    [id, req.hospitalId]).rows[0];
  if (!row) return null;
  const scope = scopeFor(req.user.role_code, req.user.permissions);
  if (!measureAllowed(scope, { id: row.m_id, code: row.code }, loadOverrides(req.user.id))) return false;
  return row;
}

// ویرایشِ محتوا (نه وضعیت) — علت، اقدام، مسئول، مهلت، درصدِ پیشرفت، مدرک.
// همان مجوزِ ساخت، چون این کسی است که دارد اقدام را واقعاً پیش می‌برد.
router.put('/corrective-actions/:id', authRequired, requirePermission('edit_measure_status'), hospitalScope,
  async (req, res) => {
    try {
      const row = mcaOwn(req, req.params.id);
      if (row === null) return res.status(404).json({ error: 'اقدام اصلاحی یافت نشد' });
      if (row === false) return res.status(403).json({ error: 'این سنجه خارج از دامنه دسترسی شماست' });
      if (['بسته‌شده', 'تأییدشده'].includes(row.status)) {
        return res.status(409).json({ error: 'اقدامِ تأییدشده/بسته‌شده دیگر قابل ویرایش نیست' });
      }
      const b = req.body || {};
      if (b.responsible_user_id) {
        const u = query('SELECT id FROM users WHERE id = ? AND hospital_id = ?',
          [b.responsible_user_id, req.hospitalId]).rows[0];
        if (!u) return res.status(400).json({ error: 'مسئولِ انتخاب‌شده نامعتبر است' });
      }
      const progress = b.progress_percent === undefined ? row.progress_percent
        : Math.max(0, Math.min(100, parseInt(b.progress_percent, 10) || 0));
      const priority = MCA_PRIORITIES.includes(b.priority) ? b.priority : row.priority;
      query(`UPDATE measure_corrective_actions SET
               title = ?, description = ?, root_cause = ?, action_text = ?,
               responsible_user_id = ?, department = ?, priority = ?,
               start_date = ?, due_date = ?, progress_percent = ?, evidence_note = ?,
               updated_at = datetime('now')
             WHERE id = ?`,
        [String(b.title || row.title).slice(0, 255), b.description ?? row.description,
          b.root_cause ?? row.root_cause, b.action_text ?? row.action_text,
          b.responsible_user_id ?? row.responsible_user_id, b.department ?? row.department, priority,
          b.start_date ?? row.start_date, b.due_date ?? row.due_date, progress,
          b.evidence_note ?? row.evidence_note, row.id]);
      await logAction({ hospitalId: req.hospitalId, userId: (req.previewAdmin && req.previewAdmin.id) || req.user.id, action: 'measure_corrective_action_update',
        entityType: 'measure_corrective_actions', entityId: row.id, details: row.code });
      res.json({ status: 'updated' });
    } catch (err) { console.error('[CorrectiveActions/update]', err); res.status(500).json({ error: 'خطای سرور' }); }
  });

// گذارِ وضعیت — تنها مسیرِ تغییرِ status. قاعده‌ی سند اینجا اجرا می‌شود: هر
// گذار باید در نقشه باشد، و رسیدن/رد/بستن فقط با approve_measure_status.
router.post('/corrective-actions/:id/transition', authRequired,
  requireAnyPermission('edit_measure_status', 'approve_measure_status'), hospitalScope, async (req, res) => {
    try {
      const row = mcaOwn(req, req.params.id);
      if (row === null) return res.status(404).json({ error: 'اقدام اصلاحی یافت نشد' });
      if (row === false) return res.status(403).json({ error: 'این سنجه خارج از دامنه دسترسی شماست' });
      const to = req.body && req.body.status;
      if (!MCA_STATUSES.includes(to)) return res.status(400).json({ error: 'وضعیتِ مقصد نامعتبر است' });
      const allowedNext = MCA_TRANSITIONS[row.status] || [];
      if (!allowedNext.includes(to)) {
        return res.status(409).json({ error: `از وضعیتِ «${row.status}» نمی‌توان مستقیم به «${to}» رفت` });
      }
      if (MCA_REVIEWER_ONLY.has(to) && !(req.user.permissions || []).includes('approve_measure_status')) {
        return res.status(403).json({ error: 'این گذار فقط با مجوزِ راستی‌آزماییِ سنجه ممکن است' });
      }
      // بستن بدون تکلیف‌های لازم ممنوع است: فقط از «تأییدشده» می‌توان بست،
      // یعنی راستی‌آزمایی واقعاً رخ داده — همان قیدی که سند صریح می‌خواهد.
      if (to === 'بسته‌شده' && row.status !== 'تأییدشده') {
        return res.status(409).json({ error: 'فقط اقدامِ تأییدشده قابل بستن است' });
      }
      const note = req.body.note ? String(req.body.note).trim().slice(0, 500) : null;
      // بازگشتِ ردشده به اجرا بدون دلیل یعنی گم‌شدنِ اینکه چرا رد شده بود.
      if (row.status === 'ردشده' && to === 'در حال اجرا' && !note) {
        return res.status(400).json({ error: 'برای بازگشت از «ردشده»، ثبتِ توضیح الزامی است' });
      }

      const set = ["status = ?", "updated_at = datetime('now')"];
      const vals = [to];
      if (to === 'تأییدشده' || to === 'ردشده') {
        set.push('verifier_user_id = ?', 'verification_result = ?', 'verification_note = ?', "verified_at = datetime('now')");
        vals.push(req.user.id, to, note);
      }
      if (to === 'بسته‌شده') { set.push('closed_by = ?', "closed_at = datetime('now')"); vals.push(req.user.id); }
      vals.push(row.id);
      query(`UPDATE measure_corrective_actions SET ${set.join(', ')} WHERE id = ?`, vals);
      query(`INSERT INTO measure_corrective_action_history (id, action_id, from_status, to_status, note, changed_by)
             VALUES (?, ?, ?, ?, ?, ?)`, [uuid(), row.id, row.status, to, note, req.user.id]);

      await logAction({ hospitalId: req.hospitalId, userId: (req.previewAdmin && req.previewAdmin.id) || req.user.id, action: 'measure_corrective_action_transition',
        entityType: 'measure_corrective_actions', entityId: row.id, details: `${row.code}: ${row.status} → ${to}` });
      res.json({ status: to });
    } catch (err) { console.error('[CorrectiveActions/transition]', err); res.status(500).json({ error: 'خطای سرور' }); }
  });

router.get('/corrective-actions/:id/history', authRequired,
  requireAnyPermission('edit_measure_status', 'approve_measure_status', 'view_accreditation_full_tree'),
  hospitalScope, (req, res) => {
    try {
      const row = mcaOwn(req, req.params.id);
      if (row === null) return res.status(404).json({ error: 'اقدام اصلاحی یافت نشد' });
      if (row === false) return res.status(403).json({ error: 'این سنجه خارج از دامنه دسترسی شماست' });
      const hist = query(
        `SELECT h.from_status, h.to_status, h.note, h.changed_at, u.full_name AS changed_by_name
         FROM measure_corrective_action_history h LEFT JOIN users u ON u.id = h.changed_by
         WHERE h.action_id = ? ORDER BY h.changed_at`, [row.id]).rows;
      res.json({ history: hist });
    } catch (err) { console.error('[CorrectiveActions/history]', err); res.status(500).json({ error: 'خطای سرور' }); }
  });

/* ---------- روش ارزیابی هر سنجه ----------
   مقدار اولیه از استنتاج کلیدواژه‌ای می‌آید و eval_source='inferred' است؛
   با اولین ویرایش انسانی 'confirmed' می‌شود و migration دیگر دستش نمی‌زند.
   ویرایش، مجوز manage_documents می‌خواهد (همان مجوز مدیر اعتباربخشی): این
   یک واقعیتِ کتاب است، نه قضاوتِ روزمره‌ی هر کاربر. */
router.put('/accreditation/eval-method/:measureId', authRequired,
  requirePermission('manage_documents'), hospitalScope, (req, res) => {
  try {
    const m = query("SELECT id FROM accreditation_sections WHERE id = ? AND level_type = 'measure'",
      [req.params.measureId]).rows[0];
    if (!m) return res.status(404).json({ error: 'سنجه یافت نشد' });
    const b = req.body || {};
    // مستندات همیشه روشن می‌ماند: هر سنجه‌ای دست‌کم یک ردّ مکتوب لازم دارد،
    // و خاموش کردن هر سه یعنی «این سنجه اصلاً راستی‌آزمایی نمی‌شود».
    const doc = 1;
    const obs = b.eval_obs ? 1 : 0;
    const itv = b.eval_itv ? 1 : 0;
    query(`UPDATE accreditation_sections
              SET eval_doc = ?, eval_obs = ?, eval_itv = ?, eval_source = 'confirmed'
            WHERE id = ?`, [doc, obs, itv, m.id]);
    res.json({ ok: true, eval_doc: doc, eval_obs: obs, eval_itv: itv, eval_source: 'confirmed' });
  } catch (err) { console.error('[EvalMethod]', err); res.status(500).json({ error: 'خطای سرور' }); }
});

/* ضریب وزنی سطح سنجه — از platform_settings، نه از کد. کلاینت همین را
   می‌خواند تا محاسبه‌ی سمت مرورگر و سمت سرور یکی بماند.
   گارد: همان اتحادِ خانواده‌ی درخت. خودِ مقادیر سراسری (platform_settings) است،
   پس hospitalScope لازم نیست — فقط «چه کسی اجازه‌ی دیدنِ مقیاسِ امتیازدهی دارد». */
const scoringWeights = require('../../../database/seed-scoring-weights');
router.get('/accreditation/scoring', authRequired,
  requireAnyPermission('view_accreditation_full_tree', 'edit_measure_status', 'view_measure_status_readonly'),
  (req, res) => {
  try { res.json({ level_weights: scoringWeights.read() }); }
  catch (err) { res.status(500).json({ error: 'خطای سرور' }); }
});

// Accreditation dashboard — همان اتحادِ خانواده‌ی درخت (مصرف‌کننده‌اش همان UI اعتباربخشی است)
const gen6Scoring = require('../../services/gen6-scoring');

router.get('/accreditation/dashboard', authRequired,
  requireAnyPermission('view_accreditation_full_tree', 'edit_measure_status', 'view_measure_status_readonly'),
  hospitalScope, (req, res) => {
  try {
    const scoreMode = String(req.query.mode || 'self');
    const report = gen6Scoring.computeGen6Readiness(req.hospitalId, statusYear(req), { score_mode: scoreMode });
    res.json(report);
  } catch (err) { console.error('[AccDashboard]', err); res.status(500).json({ error: 'خطای سرور' }); }
});

router.get('/accreditation/readiness-report', authRequired,
  requireAnyPermission('view_accreditation_full_tree', 'edit_measure_status', 'view_measure_status_readonly', 'view_all_dashboards'),
  hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const scoreMode = String(req.query.mode || 'self');
    const report = gen6Scoring.computeGen6Readiness(req.hospitalId, yr, { score_mode: scoreMode });
    const hospital = query('SELECT id, name, subdomain FROM hospitals WHERE id = ?', [req.hospitalId]).rows[0] || {};
    const profile = query('SELECT hospital_type, beds_count, province, city, ceo_name, quality_manager_name FROM hospital_profiles WHERE hospital_id = ?', [req.hospitalId]).rows[0] || {};
    const openActions = query("SELECT COUNT(*) AS c FROM measure_corrective_actions WHERE hospital_id = ? AND status NOT IN ('بسته‌شده','closed')", [req.hospitalId]).rows[0]?.c || 0;
    const evidenceCount = query('SELECT COUNT(*) AS c FROM evidence_files WHERE hospital_id = ?', [req.hospitalId]).rows[0]?.c || 0;
    let sopSummary = null;
    try {
      const safetySignals = require('../../services/safety-signals');
      sopSummary = safetySignals.getSopReviewHealth(req.hospitalId).summary;
    } catch (e) { sopSummary = null; }
    let sopProceduresCount = null;
    try {
      sopProceduresCount = Number(
        query(
          "SELECT COUNT(*) AS c FROM controlled_documents WHERE hospital_id = ? AND doc_type = 'procedure' AND COALESCE(status, 'active') <> 'archived'",
          [req.hospitalId]
        ).rows[0]?.c || 0
      );
    } catch (e) { sopProceduresCount = null; }
    res.json({
      ...report,
      hospital: { ...hospital, ...profile },
      summary_counts: {
        open_corrective_actions: openActions,
        evidence_files: evidenceCount,
        sop_total_active: sopSummary ? sopSummary.total_active : 0,
        sop_procedures_count: sopProceduresCount,
        sop_expired: sopSummary ? sopSummary.expired_count : 0,
        sop_due_30d: sopSummary ? sopSummary.due_30d_count : 0,
        sop_unscheduled: sopSummary ? sopSummary.unscheduled_count : 0,
      },
      generated_at: new Date().toISOString(),
    });
  } catch (err) { console.error('[ReadinessReport]', err); res.status(500).json({ error: 'خطای سرور' }); }
});

router.put('/accreditation/hospital-scope', authRequired,
  requireAnyPermission('manage_documents', 'edit_measure_status', 'approve_measure_status'),
  hospitalScope, (req, res) => {
  try {
    const scope = req.body && req.body.scope === 'psychiatric' ? 'psychiatric' : 'general';
    const yr = statusYear(req);
    const result = gen6Scoring.setHospitalScope(req.hospitalId, scope, yr, req.user && req.user.id);
    const report = gen6Scoring.computeGen6Readiness(req.hospitalId, yr);
    res.json({ ok: true, ...result, report });
  } catch (err) { console.error('[HospitalScope]', err); res.status(500).json({ error: 'خطای سرور' }); }
});

/* ===== Phase 3: حاکمیت نسل ششم (۵ مزیت منحصر‌به‌فرد + سوابق نظارتی مؤثر + شبیه‌ساز رتبه) ===== */
const GEN6_VIEW_PERMS = ['view_accreditation_full_tree', 'edit_measure_status', 'view_measure_status_readonly', 'view_all_dashboards'];
const GEN6_EDIT_PERMS = ['manage_documents', 'edit_measure_status', 'approve_measure_status'];

router.get('/accreditation/gen6/governance', authRequired,
  requireAnyPermission(...GEN6_VIEW_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const gov = gen6Scoring.getGovernanceSnapshot(req.hospitalId, yr);
    res.json({ year: yr, categories: gen6Scoring.ADVANTAGE_CATEGORIES, ...gov });
  } catch (err) { console.error('[Gen6Gov]', err); res.status(500).json({ error: 'خطای سرور' }); }
});

router.post('/accreditation/gen6/advantages', authRequired,
  requireAnyPermission(...GEN6_EDIT_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'عنوان مزیت منحصر‌به‌فرد الزامی است' });
    const category = gen6Scoring.ADVANTAGE_CATEGORIES[req.body?.category] ? req.body.category : 'clinical_excellence';
    const status = ['draft', 'submitted', 'approved', 'rejected'].includes(req.body?.status) ? req.body.status : 'submitted';
    const id = uuid();
    query(
      `INSERT INTO gen6_unique_advantages
        (id, hospital_id, year, title, category, description, impact_metric, evidence_ref, status, approved_by, approved_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, req.hospitalId, yr, title.slice(0, 300), category,
        String(req.body?.description || '').trim().slice(0, 2000) || null,
        String(req.body?.impact_metric || '').trim().slice(0, 400) || null,
        String(req.body?.evidence_ref || '').trim().slice(0, 400) || null,
        status,
        status === 'approved' ? (req.user?.id || null) : null,
        status === 'approved' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
        req.user?.id || null,
      ]
    );
    logAction({ hospitalId: req.hospitalId, userId: req.user?.id, action: 'gen6_advantage_create', entityType: 'gen6_unique_advantages', entityId: id, details: { title, status } });
    res.status(201).json({ ok: true, id, report: gen6Scoring.computeGen6Readiness(req.hospitalId, yr) });
  } catch (err) { console.error('[Gen6AdvCreate]', err); res.status(500).json({ error: 'خطا در ثبت مزیت' }); }
});

router.put('/accreditation/gen6/advantages/:id', authRequired,
  requireAnyPermission(...GEN6_EDIT_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const existing = query('SELECT * FROM gen6_unique_advantages WHERE id = ? AND hospital_id = ?', [req.params.id, req.hospitalId]).rows[0];
    if (!existing) return res.status(404).json({ error: 'مزیت یافت نشد' });
    const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
    if (!title) return res.status(400).json({ error: 'عنوان الزامی است' });
    const category = req.body?.category && gen6Scoring.ADVANTAGE_CATEGORIES[req.body.category] ? req.body.category : existing.category;
    const status = ['draft', 'submitted', 'approved', 'rejected'].includes(req.body?.status) ? req.body.status : existing.status;
    const approvedAt = status === 'approved' ? (existing.approved_at || new Date().toISOString().slice(0, 19).replace('T', ' ')) : null;
    const approvedBy = status === 'approved' ? (existing.approved_by || req.user?.id || null) : null;
    query(
      `UPDATE gen6_unique_advantages
       SET title = ?, category = ?, description = ?, impact_metric = ?, evidence_ref = ?,
           status = ?, approved_by = ?, approved_at = ?, updated_at = datetime('now')
       WHERE id = ? AND hospital_id = ?`,
      [
        title.slice(0, 300), category,
        req.body?.description !== undefined ? String(req.body.description).trim().slice(0, 2000) : existing.description,
        req.body?.impact_metric !== undefined ? String(req.body.impact_metric).trim().slice(0, 400) : existing.impact_metric,
        req.body?.evidence_ref !== undefined ? String(req.body.evidence_ref).trim().slice(0, 400) : existing.evidence_ref,
        status, approvedBy, approvedAt, req.params.id, req.hospitalId,
      ]
    );
    logAction({ hospitalId: req.hospitalId, userId: req.user?.id, action: 'gen6_advantage_update', entityType: 'gen6_unique_advantages', entityId: req.params.id, details: { status } });
    res.json({ ok: true, report: gen6Scoring.computeGen6Readiness(req.hospitalId, yr) });
  } catch (err) { console.error('[Gen6AdvUpdate]', err); res.status(500).json({ error: 'خطا در به‌روزرسانی مزیت' }); }
});

router.delete('/accreditation/gen6/advantages/:id', authRequired,
  requireAnyPermission(...GEN6_EDIT_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const r = query('DELETE FROM gen6_unique_advantages WHERE id = ? AND hospital_id = ?', [req.params.id, req.hospitalId]);
    if (!r.rowCount) return res.status(404).json({ error: 'مزیت یافت نشد' });
    res.json({ ok: true, report: gen6Scoring.computeGen6Readiness(req.hospitalId, yr) });
  } catch (err) { console.error('[Gen6AdvDelete]', err); res.status(500).json({ error: 'خطا در حذف مزیت' }); }
});

router.post('/accreditation/gen6/regulatory', authRequired,
  requireAnyPermission(...GEN6_EDIT_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'شرح سابقه نظارتی الزامی است' });
    const authority = String(req.body?.authority || 'معاونت درمان دانشگاه').trim().slice(0, 200);
    const severity = ['minor', 'effective', 'critical'].includes(req.body?.severity) ? req.body.severity : 'effective';
    const rankPenalty = severity === 'minor' ? 0 : Math.min(3, Math.max(1, Number(req.body?.rank_penalty) || 1));
    const status = ['active', 'resolved', 'dismissed'].includes(req.body?.status) ? req.body.status : 'active';
    const id = uuid();
    query(
      `INSERT INTO gen6_regulatory_records
        (id, hospital_id, year, title, authority, severity, rank_penalty, issue_date, resolution_note, status, resolved_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, req.hospitalId, yr, title.slice(0, 300), authority, severity, rankPenalty,
        String(req.body?.issue_date || '').trim().slice(0, 30) || null,
        String(req.body?.resolution_note || '').trim().slice(0, 1500) || null,
        status,
        status === 'resolved' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
        req.user?.id || null,
      ]
    );
    logAction({ hospitalId: req.hospitalId, userId: req.user?.id, action: 'gen6_regulatory_create', entityType: 'gen6_regulatory_records', entityId: id, details: { title, severity, status } });
    res.status(201).json({ ok: true, id, report: gen6Scoring.computeGen6Readiness(req.hospitalId, yr) });
  } catch (err) { console.error('[Gen6RegCreate]', err); res.status(500).json({ error: 'خطا در ثبت سابقه نظارتی' }); }
});

router.put('/accreditation/gen6/regulatory/:id', authRequired,
  requireAnyPermission(...GEN6_EDIT_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const existing = query('SELECT * FROM gen6_regulatory_records WHERE id = ? AND hospital_id = ?', [req.params.id, req.hospitalId]).rows[0];
    if (!existing) return res.status(404).json({ error: 'رکورد یافت نشد' });
    const status = ['active', 'resolved', 'dismissed'].includes(req.body?.status) ? req.body.status : existing.status;
    const severity = ['minor', 'effective', 'critical'].includes(req.body?.severity) ? req.body.severity : existing.severity;
    const rankPenalty = severity === 'minor' ? 0 : Math.min(3, Math.max(1, Number(req.body?.rank_penalty ?? existing.rank_penalty) || 1));
    const resolvedAt = status === 'resolved' ? (existing.resolved_at || new Date().toISOString().slice(0, 19).replace('T', ' ')) : null;
    query(
      `UPDATE gen6_regulatory_records
       SET title = ?, authority = ?, severity = ?, rank_penalty = ?, issue_date = ?,
           resolution_note = ?, status = ?, resolved_at = ?, updated_at = datetime('now')
       WHERE id = ? AND hospital_id = ?`,
      [
        (req.body?.title !== undefined ? String(req.body.title).trim() : existing.title).slice(0, 300),
        (req.body?.authority !== undefined ? String(req.body.authority).trim() : existing.authority).slice(0, 200),
        severity, rankPenalty,
        req.body?.issue_date !== undefined ? String(req.body.issue_date).trim().slice(0, 30) : existing.issue_date,
        req.body?.resolution_note !== undefined ? String(req.body.resolution_note).trim().slice(0, 1500) : existing.resolution_note,
        status, resolvedAt, req.params.id, req.hospitalId,
      ]
    );
    res.json({ ok: true, report: gen6Scoring.computeGen6Readiness(req.hospitalId, yr) });
  } catch (err) { console.error('[Gen6RegUpdate]', err); res.status(500).json({ error: 'خطا در به‌روزرسانی سابقه نظارتی' }); }
});

router.delete('/accreditation/gen6/regulatory/:id', authRequired,
  requireAnyPermission(...GEN6_EDIT_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const r = query('DELETE FROM gen6_regulatory_records WHERE id = ? AND hospital_id = ?', [req.params.id, req.hospitalId]);
    if (!r.rowCount) return res.status(404).json({ error: 'رکورد یافت نشد' });
    res.json({ ok: true, report: gen6Scoring.computeGen6Readiness(req.hospitalId, yr) });
  } catch (err) { console.error('[Gen6RegDelete]', err); res.status(500).json({ error: 'خطا در حذف سابقه نظارتی' }); }
});

router.get('/accreditation/gen6/simulator', authRequired,
  requireAnyPermission(...GEN6_VIEW_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const sim = gen6Scoring.simulateGen6Upgrade(req.hospitalId, yr, {
      target_rank: req.query.target_rank ? String(req.query.target_rank) : undefined,
      score_mode: req.query.mode ? String(req.query.mode) : 'self',
    });
    res.json(sim);
  } catch (err) { console.error('[Gen6SimGet]', err); res.status(500).json({ error: 'خطا در اجرای شبیه‌ساز' }); }
});

router.post('/accreditation/gen6/simulate', authRequired,
  requireAnyPermission(...GEN6_VIEW_PERMS), hospitalScope, (req, res) => {
  try {
    const yr = statusYear(req);
    const body = req.body || {};
    const sim = gen6Scoring.simulateGen6Upgrade(req.hospitalId, yr, {
      target_rank: body.target_rank ? String(body.target_rank) : undefined,
      score_mode: body.score_mode ? String(body.score_mode) : 'self',
      measure_overrides: (body.measure_overrides && typeof body.measure_overrides === 'object') ? body.measure_overrides : undefined,
      extra_advantages: Number(body.extra_advantages) || 0,
      resolve_regulatory: !!body.resolve_regulatory,
    });
    res.json(sim);
  } catch (err) { console.error('[Gen6SimPost]', err); res.status(500).json({ error: 'خطا در شبیه‌سازی سناریو' }); }
});


module.exports = router;
