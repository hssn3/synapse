/**
 * Enterprise RBAC Frontend Guard
 * Provides window.can(resource, action) and automated UI hardening.
 */
(function(window) {
  'use strict';

  let userPermissions = new Set();
  let currentRoleCode = null;
  let syncPromise = null;
  let lastSyncedUserId = null;
  let lastSyncAt = 0;

  async function syncPermissions(force) {
    const hasActiveUser = !!(window.S && window.S.user);
    if (!hasActiveUser) {
      userPermissions = new Set();
      currentRoleCode = null;
      lastSyncedUserId = null;
      lastSyncAt = 0;
      return;
    }

    const activeUserId = (window.S.user.id != null)
      ? String(window.S.user.id)
      : null;

    if (syncPromise) return syncPromise;
    if (!force && activeUserId && activeUserId === lastSyncedUserId && currentRoleCode && (Date.now() - lastSyncAt) < 2000) {
      applyRbacUiGuards();
      return;
    }

    syncPromise = (async () => {
      try {
        const res = await fetch('/api/rbac/my-permissions', { credentials: 'same-origin' });
        if (res.status === 401) {
          userPermissions = new Set();
          currentRoleCode = null;
          lastSyncedUserId = null;
          lastSyncAt = 0;
          return;
        }
        if (res.ok) {
          const data = await res.json();
          currentRoleCode = data.role_code;
          lastSyncedUserId = data.user_id != null ? String(data.user_id) : activeUserId;
          lastSyncAt = Date.now();
          userPermissions = new Set(data.permissions || []);
          applyRbacUiGuards();
        }
      } catch (e) {
        console.warn('[RbacGuard] Could not sync permissions:', e.message);
      } finally {
        syncPromise = null;
      }
    })();

    return syncPromise;
  }

  function can(resource, action) {
    if (userPermissions.has('*') || userPermissions.has('*:*:*')) return true;

    let domain = 'form';
    let target = resource;
    if (resource.includes(':')) {
      const parts = resource.split(':');
      domain = parts[0];
      target = parts[1];
    }

    const key = `${domain}:${target}:${action}`;
    const wildcard = `${domain}:${target}:*`;

    return userPermissions.has(key) || userPermissions.has(wildcard);
  }

  function applyRbacUiGuards() {
    document.querySelectorAll('[data-can]').forEach(el => {
      const canSpec = el.getAttribute('data-can'); // format: "monthly_program:edit" or "form:monthly_program:approve"
      const [res, act] = canSpec.split(':');
      const isAllowed = can(res, act || 'view');

      const behavior = el.getAttribute('data-can-behavior') || 'disable';

      if (!isAllowed) {
        if (behavior === 'hide') {
          el.style.display = 'none';
        } else {
          el.setAttribute('disabled', 'true');
          el.setAttribute('aria-disabled', 'true');
          el.classList.add('rbac-disabled');
          el.title = `عدم صلاحیت دسترسی — اقدام «${act}» برای نقش شما مجاز نیست.`;
        }
      } else {
        if (behavior === 'hide') {
          el.style.display = '';
        } else {
          el.removeAttribute('disabled');
          el.removeAttribute('aria-disabled');
          el.classList.remove('rbac-disabled');
          el.removeAttribute('title');
        }
      }
    });
  }

  window.RbacGuard = {
    sync: syncPermissions,
    can,
    apply: applyRbacUiGuards,
    getRole: () => currentRoleCode
  };

  window.can = can;

  // همگام‌سازی خودکار فقط وقتی نشست فعال قبلاً بارگذاری شده باشد؛
  // در صفحه ورود (پیش از احراز هویت) نباید درخواست /api/rbac/my-permissions ارسال شود
  // تا خطای 401 در کنسول مرورگر ثبت نشود. پس از ورود/بازیابی نشست، enterApp → RbacGuard.sync() اجرا می‌شود.
  if (window.S && window.S.user) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => syncPermissions());
    } else {
      syncPermissions();
    }
  }
})(window);
