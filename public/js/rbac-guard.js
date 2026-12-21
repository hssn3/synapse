/**
 * Enterprise RBAC Frontend Guard
 * Provides window.can(resource, action) and automated UI hardening.
 */
(function(window) {
  'use strict';

  let userPermissions = new Set();
  let currentRoleCode = null;

  async function syncPermissions(force) {
    if (!force && !(window.S && window.S.user)) {
      userPermissions = new Set();
      currentRoleCode = null;
      return;
    }
    try {
      const res = await fetch('/api/rbac/my-permissions', { credentials: 'same-origin' });
      if (res.status === 401) {
        // پیش از ورود هیچ نشستی وجود ندارد؛ این «خطا» نیست و نباید کنسول را قرمز کند.
        // گاردریل پس از ورود دوباره همگام می‌شود (enterApp → RbacGuard.sync).
        userPermissions = new Set();
        currentRoleCode = null;
        return;
      }
      if (res.ok) {
        const data = await res.json();
        currentRoleCode = data.role_code;
        userPermissions = new Set(data.permissions || []);
        applyRbacUiGuards();
      }
    } catch (e) {
      console.warn('[RbacGuard] Could not sync permissions:', e.message);
    }
  }

  function can(resource, action) {
    if (userPermissions.has('*') || userPermissions.has('*:*:*')) return true;
    if (!resource) return false;

    // پشتیبانی از کلیدهای تخت (مثل edit_measure_status)
    if (!action) {
      return userPermissions.has(resource);
    }

    let domain = 'form';
    let target = resource;
    if (resource.includes(':')) {
      const parts = resource.split(':');
      domain = parts[0];
      target = parts[1];
    }

    const resUnderscore = target.replace(/-/g, '_');
    const resDash = target.replace(/_/g, '-');
    return userPermissions.has(`${domain}:${resUnderscore}:${action}`)
      || userPermissions.has(`${domain}:${resDash}:${action}`)
      || userPermissions.has(`${domain}:${resUnderscore}:*`)
      || userPermissions.has(`${domain}:${resDash}:*`);
  }

  function applyRbacUiGuards() {
    document.querySelectorAll('[data-can]').forEach(el => {
      const canSpec = String(el.getAttribute('data-can') || '').trim(); // "monthly_program:edit" | "form:monthly_program:approve" | "edit_measure_status"
      if (!canSpec) return;
      const parts = canSpec.split(':');
      let isAllowed = false;
      let actLabel = 'دسترسی';
      if (parts.length >= 3) {
        actLabel = parts.slice(2).join(':');
        isAllowed = can(`${parts[0]}:${parts[1]}`, actLabel);
      } else if (parts.length === 2) {
        actLabel = parts[1];
        isAllowed = can(parts[0], parts[1]);
      } else {
        actLabel = parts[0];
        isAllowed = can(parts[0]);
      }

      const behavior = el.getAttribute('data-can-behavior') || 'disable';

      if (!isAllowed) {
        if (behavior === 'hide') {
          el.style.display = 'none';
        } else {
          el.setAttribute('disabled', 'true');
          el.setAttribute('aria-disabled', 'true');
          el.classList.add('rbac-disabled');
          el.title = `عدم صلاحیت دسترسی — اقدام «${actLabel}» برای نقش شما مجاز نیست.`;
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

  // همگام‌سازی فقط پس از احراز هویت؛ پیش از ورود هیچ درخواست 401 ارسال نمی‌شود
  function maybeInitialSync() {
    if (window.S && window.S.user) syncPermissions(true);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', maybeInitialSync);
  } else {
    maybeInitialSync();
  }
})(window);
