'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ROUTER_PATH = path.join(ROOT, 'public/js/core/08-router-routes.js');
const KARTABL_PATH = path.join(ROOT, 'public/js/views/collaboration/reports-kartabl.js');
const DOCS_VIEW_PATH = path.join(ROOT, 'public/js/views/documents/controlled-docs.js');
const ASSISTANT_ROUTES_PATH = path.join(ROOT, 'src/modules/core/assistant-legacy.routes.js');
const ROLES_JSON_PATH = path.join(ROOT, 'database/ROLES_AND_PERMISSIONS.json');
const SEED_DOCS_PATH = path.join(ROOT, 'database/seed-documents.js');
const SEED_MGMT_PATH = path.join(ROOT, 'database/seed-management-roles.js');

test('knowledge sidebar navigation label matches Dana Knowledge Base destination', () => {
  const routerSrc = fs.readFileSync(ROUTER_PATH, 'utf8');
  const kartablSrc = fs.readFileSync(KARTABL_PATH, 'utf8');

  assert.ok(
    !routerSrc.includes('گفتگو آنلاین (دانا)'),
    'Sidebar navigation must not label #knowledge as گفتگو آنلاین (دانا)'
  );
  assert.ok(
    routerSrc.includes("canManageDocs()?[{k:'knowledge',  i:ic('message'),   t:'بانک دانش دانا'}]:[]"),
    'Sidebar navigation entry for #knowledge must use label بانک دانش دانا gated by canManageDocs()'
  );
  assert.ok(
    routerSrc.includes("quality.push({k:'knowledge',i:ic('docs'),t:'بانک دانش دانا'})"),
    'Quality hub card for #knowledge must use label بانک دانش دانا'
  );
  assert.ok(
    routerSrc.includes('knowledge:renderKnowledge'),
    'Router dispatcher must route #knowledge to renderKnowledge'
  );
  assert.ok(
    kartablSrc.includes("$('ptitle').textContent='بانک دانش دانا';"),
    'renderKnowledge must set page title to بانک دانش دانا'
  );
  assert.ok(
    kartablSrc.includes('<h3>بانک دانش دانا</h3>'),
    'renderKnowledge must render heading بانک دانش دانا'
  );
});

test('Dana Knowledge Base endpoints and UI actions align with manage_documents RBAC matrix', () => {
  const routesSrc = fs.readFileSync(ASSISTANT_ROUTES_PATH, 'utf8');
  const docsViewSrc = fs.readFileSync(DOCS_VIEW_PATH, 'utf8');
  const kartablSrc = fs.readFileSync(KARTABL_PATH, 'utf8');
  const rolesData = JSON.parse(fs.readFileSync(ROLES_JSON_PATH, 'utf8'));
  const seedDocsSrc = fs.readFileSync(SEED_DOCS_PATH, 'utf8');
  const seedMgmtSrc = fs.readFileSync(SEED_MGMT_PATH, 'utf8');

  // Frontend permission helper matches backend permission code
  assert.ok(
    docsViewSrc.includes("const canManageDocs = () => (S.user?.permissions||[]).includes('manage_documents');"),
    'canManageDocs must check manage_documents permission'
  );

  // All server knowledge endpoints require manage_documents + hospitalScope
  const expectedRouteGuards = [
    "router.get('/assistant/knowledge', authRequired, requireAnyPermission('manage_documents'), hospitalScope,",
    "router.post('/assistant/knowledge/:id/approve', authRequired, requireAnyPermission('manage_documents'), hospitalScope,",
    "router.post('/assistant/knowledge/:id/reject', authRequired, requireAnyPermission('manage_documents'), hospitalScope,",
    "router.delete('/assistant/knowledge/:id', authRequired, requireAnyPermission('manage_documents'), hospitalScope,",
  ];
  for (const guard of expectedRouteGuards) {
    assert.ok(routesSrc.includes(guard), `Missing expected RBAC guard: ${guard}`);
  }

  // RBAC matrix in ROLES_AND_PERMISSIONS.json
  const rolesWithManageDocs = Object.entries(rolesData.roles)
    .filter(([, cfg]) => Array.isArray(cfg.permissions) && cfg.permissions.includes('manage_documents'))
    .map(([code]) => code)
    .sort();

  assert.deepEqual(
    rolesWithManageDocs,
    [
      'accreditation_manager',
      'admin',
      'environmental_health_officer',
      'nursing_director',
      'occupational_health_officer',
      'quality_control_manager',
      'technical_officer',
    ],
    'Roles with manage_documents in ROLES_AND_PERMISSIONS.json must match defined RBAC matrix'
  );

  // Specifically verify nursing_director is authorized and non-document-manager roles are not
  assert.ok(
    rolesData.roles.nursing_director.permissions.includes('manage_documents'),
    'nursing_director must have manage_documents per RBAC definition'
  );
  assert.ok(
    seedDocsSrc.includes("nursing_director: ['manage_documents', 'view_documents']"),
    'seed-documents.js must grant manage_documents to nursing_director'
  );
  for (const extraCode of ['medical_equipment_engineer', 'it_manager', 'medical_records_manager', 'logistics_manager']) {
    const idx = seedMgmtSrc.indexOf(`code: '${extraCode}'`);
    assert.notEqual(idx, -1, `${extraCode} missing in seed-management-roles.js`);
    const nextIdx = seedMgmtSrc.indexOf('code:', idx + 10);
    const block = seedMgmtSrc.slice(idx, nextIdx === -1 ? seedMgmtSrc.length : nextIdx);
    assert.ok(block.includes("'manage_documents'"), `${extraCode} must include manage_documents in seed-management-roles.js`);
  }

  const unauthorizedRoles = [
    'hospital_president',
    'hr_manager',
    'financial_manager',
    'accounting_manager',
    'nutrition_manager',
    'clinical_supervisor',
    'education_supervisor',
    'infection_control_supervisor',
    'nursing_office_assistant',
    'breastfeeding_specialist',
    'staff_nurse',
    'anonymous_reporter',
  ];
  for (const code of unauthorizedRoles) {
    assert.ok(
      !rolesData.roles[code].permissions.includes('manage_documents'),
      `Role ${code} must not have manage_documents`
    );
  }

  // UI review actions remain intact for manage_documents holders
  assert.ok(kartablSrc.includes("onclick=\"knDecide('${k.id}','approve')\""), 'Approve button must remain rendered');
  assert.ok(kartablSrc.includes("onclick=\"knDecide('${k.id}','reject')\""), 'Reject button must remain rendered');
  assert.ok(kartablSrc.includes("onclick=\"knDecide('${k.id}','delete')\""), 'Delete button must remain rendered');
});
