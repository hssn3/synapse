'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const DATA_LOADER_PATH = path.join(ROOT, 'public/js/core/06-data-loader.js');
const ROUTER_NAV_PATH = path.join(ROOT, 'public/js/core/07-router-nav.js');
const ROUTER_ROUTES_PATH = path.join(ROOT, 'public/js/core/08-router-routes.js');

function createRouterSandbox(initialHash = '') {
  const rendered = [];
  const crumbCalls = [];
  const historyCalls = [];
  const storageMap = new Map();
  const localMap = new Map();

  const makeClassList = () => {
    const set = new Set();
    return {
      add: (c) => set.add(c),
      remove: (c) => set.delete(c),
      contains: (c) => set.has(c),
      toggle: (c, force) => {
        if (force === undefined) {
          if (set.has(c)) { set.delete(c); return false; }
          set.add(c); return true;
        }
        if (force) set.add(c); else set.delete(c);
        return !!force;
      },
      _set: set,
    };
  };

  const navItems = [
    { dataset: { p: 'acc' }, classList: makeClassList() },
    { dataset: { p: 'directives' }, classList: makeClassList() },
    { dataset: { p: 'dash' }, classList: makeClassList() },
  ];

  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
    side: { classList: makeClassList() },
    navcrumb: { innerHTML: '' },
  };

  const locationObj = { hash: initialHash };
  const historyObj = {
    pushState: (_s, _t, url) => { historyCalls.push({ op: 'pushState', url }); locationObj.hash = url; },
    replaceState: (_s, _t, url) => { historyCalls.push({ op: 'replaceState', url }); locationObj.hash = url; },
  };

  const windowObj = {
    location: locationObj,
    history: historyObj,
    innerWidth: 1280,
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const documentObj = {
    addEventListener: () => {},
    removeEventListener: () => {},
    getElementById: (id) => dom[id] || null,
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === '.nitem[data-p]' || sel === '#side .nitem[data-p]') return navItems;
      return [];
    },
  };

  const sandbox = {
    console,
    setTimeout: () => 0,
    clearTimeout: () => {},
    window: windowObj,
    document: documentObj,
    location: locationObj,
    history: historyObj,
    sessionStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => { storageMap.set(k, String(v)); },
      removeItem: (k) => { storageMap.delete(k); },
    },
    localStorage: {
      getItem: (k) => (localMap.has(k) ? localMap.get(k) : null),
      setItem: (k, v) => { localMap.set(k, String(v)); },
      removeItem: (k) => { localMap.delete(k); },
    },
    S: {
      user: { id: 'u-1', role_code: 'staff_nurse', full_name: 'پرستار نمونه', permissions: [] },
      page: '',
      features: {},
    },
    HUB_OF: {},
    $: (id) => dom[id] || null,
    API: { resetRouteAbort: () => {} },
    setLandscape: () => {},
    renderPageCrumbs: (p) => { crumbCalls.push(p); },
    renderDirectives: () => { rendered.push('directives'); dom.ptitle.textContent = 'ابلاغیه و دستور'; },
    renderAccHub: () => { rendered.push('acc'); },
    renderDash: () => { rendered.push('dash'); },
    renderKnowledge: () => { rendered.push('knowledge'); },
    renderDutiesHub: () => { rendered.push('duties'); },
    renderInbox: () => { rendered.push('inbox'); },
    renderMessages: () => { rendered.push('messages'); },
    renderSettings: () => { rendered.push('settings'); },
    renderMeasures: () => { rendered.push('measures'); },
    renderReports: () => { rendered.push('reports'); },
    renderReviewGaps: () => { rendered.push('reviewgaps'); },
    renderUsers: () => { rendered.push('users'); },
    renderCommittees: () => { rendered.push('committees'); },
    renderDocuments: () => { rendered.push('documents'); },
    renderChecklists: () => { rendered.push('checklists'); },
    renderAudits: () => { rendered.push('audits'); },
    renderWalkarounds: () => { rendered.push('walkarounds'); },
    renderProcesses: () => { rendered.push('processes'); },
    renderPrograms: () => { rendered.push('programs'); },
    renderTraining: () => { rendered.push('training'); },
    renderBsc: () => { rendered.push('bsc'); },
    renderIndicators: () => { rendered.push('indicators'); },
    renderCalendar: () => { rendered.push('calendar'); },
    renderOrg: () => { rendered.push('orgstructure'); },
    renderOrgChart: () => { rendered.push('orgchart'); },
    renderNursing: () => { rendered.push('nursing'); },
    renderSupport: () => { rendered.push('support'); },
    renderManagement: () => { rendered.push('management'); },
    renderHeadNurse: () => { rendered.push('headnurse'); },
    renderShiftSchedule: () => { rendered.push('staffshift'); },
    renderShiftAttendance: () => { rendered.push('shiftatt'); },
    renderFacilityAssets: () => { rendered.push('assets'); },
    renderPharmacy: () => { rendered.push('pharmacy'); },
    renderDisaster: () => { rendered.push('disaster'); },
    renderInfection: () => { rendered.push('infection'); },
    renderOccHealth: () => { rendered.push('occhealth'); },
    renderHrDev: () => { rendered.push('hrdev'); },
    renderVendors: () => { rendered.push('vendors'); },
    renderNsupervision: () => { rendered.push('nsupervision'); },
    renderFinance: () => { rendered.push('finance'); },
    renderPatientFocus: () => { rendered.push('patientfocus'); },
    renderEducation: () => { rendered.push('education'); },
    renderBlood: () => { rendered.push('blood'); },
    renderLab: () => { rendered.push('lab'); },
    renderImaging: () => { rendered.push('imaging'); },
    renderErrors: () => { rendered.push('errors'); },
    renderFmea: () => { rendered.push('fmea'); },
    renderActivities: () => { rendered.push('activities'); },
    renderRoleGuide: () => { rendered.push('guide'); },
    renderProfile: () => { rendered.push('profile'); },
    renderSatisfactionResults: () => { rendered.push('satisfaction'); },
    renderFollowup: () => { rendered.push('followup'); },
    renderDocCodes: () => { rendered.push('doccodes'); },
    renderTenures: () => { rendered.push('tenures'); },
    renderFormBuilder: () => { rendered.push('formbuilder'); },
    renderFormFiller: () => { rendered.push('forms'); },
    renderCrm: () => { rendered.push('crm'); },
    renderSafeSurgery: () => { rendered.push('safesurgery'); },
    renderMedRecon: () => { rendered.push('medrecon'); },
    renderWasteLog: () => { rendered.push('waste'); },
    renderLogin: () => { rendered.push('login'); },
    esc: (s) => String(s == null ? '' : s),
    fa: (n) => String(n),
    ic: () => '',
  };

  const ctx = vm.createContext(sandbox);
  for (const filePath of [DATA_LOADER_PATH, ROUTER_NAV_PATH, ROUTER_ROUTES_PATH]) {
    const src = fs.readFileSync(filePath, 'utf8');
    vm.runInContext(src, ctx, { filename: path.basename(filePath) });
  }

  return { ctx, sandbox, dom, navItems, rendered, crumbCalls, historyCalls, storageMap, locationObj };
}

test('#announcements is recognized as a valid alias for directives and never falls back to #acc', () => {
  const { ctx, sandbox, dom, navItems, rendered, crumbCalls, storageMap } = createRouterSandbox('#announcements');

  assert.equal(vm.runInContext("resolveAppPageAlias('announcements')", ctx), 'directives');
  assert.equal(vm.runInContext("resolveAppPageAlias('ANNOUNCEMENTS')", ctx), 'directives');
  assert.equal(vm.runInContext("isValidAppPage('announcements')", ctx), true);
  assert.equal(vm.runInContext("isValidAppPage('directives')", ctx), true);
  assert.equal(vm.runInContext("isValidAppPage('unknown_page_xyz')", ctx), false);

  const parsed = vm.runInContext('parseHashRoute()', ctx);
  assert.equal(parsed.raw, 'announcements');
  assert.equal(parsed.page, 'directives');

  const initRoute = vm.runInContext('getInitialRoute()', ctx);
  assert.equal(initRoute.page, 'directives');

  vm.runInContext('handleRoute(getInitialRoute(), { isInitialBoot: true });', ctx);

  assert.deepEqual(rendered, ['directives'], '#announcements must render renderDirectives, not renderAccHub');
  assert.equal(sandbox.S.page, 'directives');
  assert.equal(dom.ptitle.textContent, 'ابلاغیه و دستور');
  assert.deepEqual(crumbCalls, ['directives']);
  assert.equal(storageMap.get('p_last_page'), 'directives');

  const directivesNav = navItems.find((n) => n.dataset.p === 'directives');
  const accNav = navItems.find((n) => n.dataset.p === 'acc');
  assert.equal(directivesNav.classList.contains('on'), true, 'Sidebar directives item must be highlighted');
  assert.equal(accNav.classList.contains('on'), false, 'Sidebar acc item must not be highlighted');
});

test('direct go("announcements"), handleRoute({ page: "announcements" }), and sessionStorage fallback all resolve to directives', () => {
  const { ctx, sandbox, rendered, locationObj, storageMap } = createRouterSandbox('');

  // 1) handleRoute called with unnormalized alias route object
  vm.runInContext("handleRoute({ raw: 'announcements', page: 'announcements', segments: ['announcements'], subPath: '', params: {} });", ctx);
  assert.deepEqual(rendered, ['directives']);
  assert.equal(sandbox.S.page, 'directives');

  // 2) go('announcements') resolves cleanly and updates hash to #directives
  rendered.length = 0;
  vm.runInContext("go('announcements');", ctx);
  assert.deepEqual(rendered, ['directives']);
  assert.equal(sandbox.S.page, 'directives');
  assert.equal(locationObj.hash, '#directives');

  // 3) sessionStorage legacy p_last_page='announcements' resolves to directives on boot without hash
  locationObj.hash = '';
  storageMap.set('p_last_page', 'announcements');
  const restored = vm.runInContext('getInitialRoute()', ctx);
  assert.equal(restored.page, 'directives');

  // 4) Invalid routes still fall back to defaultLanding() (#acc)
  rendered.length = 0;
  vm.runInContext("handleRoute({ raw: 'does-not-exist', page: 'does-not-exist', segments: ['does-not-exist'], subPath: '', params: {} });", ctx);
  assert.deepEqual(rendered, ['acc']);
  assert.equal(sandbox.S.page, 'acc');
});
