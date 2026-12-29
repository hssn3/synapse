'use strict';
/**
 * آزمون رگرسیون بومی‌سازی خطاهای گذرای شبکه/لغو درخواست (AbortError / Failed to fetch / HTTP)
 * هنگام ریلود مستقیم هش (مانند #errors) و بارگذاری اولیه سامانه.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const REPO_ROOT = path.resolve(__dirname, '..');
const API_JS_PATH = path.join(REPO_ROOT, 'public', 'js', 'api.js');
const ERRORS_JS_PATH = path.join(REPO_ROOT, 'public', 'js', 'views', 'quality', 'fmea-errors.js');
const LOADER_JS_PATH = path.join(REPO_ROOT, 'public', 'js', 'core', '06-data-loader.js');
const DIST_DIR = path.join(REPO_ROOT, 'public', 'dist');

function loadApiSandbox(mockFetch) {
  const src = fs.readFileSync(API_JS_PATH, 'utf8');
  const ctx = {
    fetch: mockFetch,
    AbortController,
    URL,
    URLSearchParams,
    location: { pathname: '/synapse/', search: '', origin: 'https://hsssn.ir', hash: '#errors' },
    window: { __SYNAPSE_BASE__: '/synapse' },
    S: { user: { id: 1, role_code: 'quality_manager' }, year: 1405, page: 'errors' },
    sessionStorage: { removeItem() {} },
    document: { getElementById() { return null; } },
    setTimeout,
    clearTimeout,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.__API = API;', ctx, { filename: 'api.js' });
  return ctx.__API;
}

function loadRenderErrorsSandbox(apiObj) {
  const src = fs.readFileSync(ERRORS_JS_PATH, 'utf8');
  const els = {
    ptitle: { textContent: '' },
    content: { innerHTML: '' },
  };
  const ctx = {
    $: (id) => els[id] || { textContent: '', innerHTML: '' },
    S: {
      user: { permissions: ['manage_medical_error_reports', 'submit_medical_error_report'] },
      page: 'errors',
      year: '1405',
    },
    API: apiObj,
    fa: (v) => String(v),
    esc: (v) => String(v == null ? '' : v),
    ic: () => '',
    help: () => '',
    drowNext: () => 1,
    drowBtn: () => '',
    drowRow: () => '',
    dp: () => '',
    toast: () => {},
    window: { addEventListener() {} },
    document: { getElementById: (id) => els[id] || null, addEventListener() {} },
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.__renderErrors = renderErrors; this.__MER = MER; this.__els = { ptitle: $("ptitle"), content: $("content") };', ctx, { filename: 'fmea-errors.js' });
  return { renderErrors: ctx.__renderErrors, MER: ctx.__MER, els, S: ctx.S };
}

describe('رگرسیون جلوگیری از نمایش خطای خام انگلیسی هنگام ریلود مستقیم هش و بارگذاری اولیه', () => {
  it('API.req خطای AbortError مرورگر را به پیام فارسی «در حال بارگذاری…» تبدیل می‌کند و پرچم isAbort را حفظ می‌کند', async () => {
    const abortExc = new Error('signal is aborted without reason');
    abortExc.name = 'AbortError';
    const api = loadApiSandbox(async () => { throw abortExc; });

    await assert.rejects(
      () => api.req('/medical-errors'),
      (err) => {
        assert.equal(err.isAbort, true);
        assert.equal(err.name, 'AbortError');
        assert.equal(err.message, 'در حال بارگذاری…');
        assert.doesNotMatch(err.message, /[A-Za-z]{3,}/);
        return true;
      }
    );
  });

  it('API.req خطای خام شبکه (Failed to fetch / Load failed) و خطای انگلیسی HTTP را به فارسی دوستانه تبدیل می‌کند', async () => {
    const apiNet = loadApiSandbox(async () => { throw new TypeError('Failed to fetch'); });
    await assert.rejects(
      () => apiNet.req('/medical-errors'),
      (err) => {
        assert.equal(err.isNetworkError, true);
        assert.match(err.message, /[\u0600-\u06FF]/);
        assert.doesNotMatch(err.message, /Failed to fetch/i);
        return true;
      }
    );

    const api503 = loadApiSandbox(async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: 'Service Unavailable' }),
    }));
    await assert.rejects(
      () => api503.req('/medical-errors'),
      (err) => {
        assert.equal(err.status, 503);
        assert.match(err.message, /[\u0600-\u06FF]/);
        assert.doesNotMatch(err.message, /Service Unavailable/i);
        return true;
      }
    );

    const apiFa = loadApiSandbox(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: 'شرح خطا الزامی است' }),
    }));
    await assert.rejects(
      () => apiFa.req('/medical-errors'),
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.message, 'شرح خطا الزامی است');
        return true;
      }
    );
  });

  it('renderErrors هنگام AbortError گذرا روی ریلود #errors خودکار بازیابی می‌شود و هرگز خطای خام انگلیسی نمایش نمی‌دهد', async () => {
    let calls = 0;
    const api = loadApiSandbox(async () => {
      calls += 1;
      if (calls === 1) {
        const abortExc = new Error('The user aborted a request.');
        abortExc.name = 'AbortError';
        throw abortExc;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          reports: [{ id: 1, tracking_code: 'ERR-1405-01', description: 'خطای نمونه', severity: 'minor', evaluation_status: 'در انتظار بررسی' }],
          total_all: 1,
          pending_review_year: 1,
          pending_review_all: 1,
        }),
      };
    });
    api.resetRouteAbort();
    api._routeCtrl.abort();

    const { renderErrors, els } = loadRenderErrorsSandbox(api);
    await renderErrors();

    assert.equal(calls, 2);
    assert.match(els.content.innerHTML, /ERR-1405-01/);
    assert.doesNotMatch(els.content.innerHTML, /aborted|Failed to fetch/i);
  });

  it('renderErrors هنگام خطای ماندگار شبکه فقط پیام فارسی دوستانه با دکمه تلاش دوباره نشان می‌دهد', async () => {
    const api = loadApiSandbox(async () => { throw new TypeError('Failed to fetch'); });
    const { renderErrors, els } = loadRenderErrorsSandbox(api);
    await renderErrors();

    assert.match(els.content.innerHTML, /تلاش دوباره/);
    assert.match(els.content.innerHTML, /[\u0600-\u06FF]/);
    assert.doesNotMatch(els.content.innerHTML, /Failed to fetch|NetworkError/i);
  });

  it('اصلاحات بومی‌سازی خطا در 06-data-loader.js و باندل تولیدی dist حضور دارد', () => {
    const loaderSrc = fs.readFileSync(LOADER_JS_PATH, 'utf8');
    assert.match(loaderSrc, /API\.localizeErrorMessage/);

    const bundleFiles = fs.readdirSync(DIST_DIR).filter((f) => f.endsWith('.bundle.js'));
    assert.ok(bundleFiles.length > 0, 'باندل‌های dist یافت نشد');
    const combinedBundle = bundleFiles.map((f) => fs.readFileSync(path.join(DIST_DIR, f), 'utf8')).join('\n');
    assert.match(combinedBundle, /localizeErrorMessage/);
    assert.match(combinedBundle, /_wrapFetchError/);
    assert.match(combinedBundle, /_listReqId/);
  });
});
