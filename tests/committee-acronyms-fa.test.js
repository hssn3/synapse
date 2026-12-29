'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const DANA_MSG_PATH = path.join(ROOT, 'public/js/views/collaboration/dana-messages.js');
const SEED_MD3_PATH = path.join(ROOT, 'database/seed-md3-final.js');

function loadFormatter() {
  const src = fs.readFileSync(DANA_MSG_PATH, 'utf8');
  const start = src.indexOf('const COMMITTEE_ACRONYM_GLOSS=');
  assert.notEqual(start, -1, 'COMMITTEE_ACRONYM_GLOSS definition missing in dana-messages.js');
  const end = src.indexOf('async function renderCommittees()', start);
  assert.notEqual(end, -1, 'renderCommittees marker missing after formatCommitteeAcronyms');
  const snippet = src.slice(start, end) + '\nthis.formatCommitteeAcronyms = formatCommitteeAcronyms;';
  const ctx = {};
  vm.runInNewContext(snippet, ctx);
  assert.equal(typeof ctx.formatCommitteeAcronyms, 'function');
  return { src, formatCommitteeAcronyms: ctx.formatCommitteeAcronyms };
}

test('committees page renders Persian explanations next to DTC, DUE, and Sentinel without altering data', () => {
  const { src, formatCommitteeAcronyms } = loadFormatter();

  // Wired into card title, print register, and detail panel header
  assert.ok(
    src.includes('${esc(formatCommitteeAcronyms(c.name))}'),
    'drawCommittees/loadCommitteeDetail must render committee names via formatCommitteeAcronyms'
  );
  assert.ok(
    src.includes('rows:COMS.map(c=>[esc(formatCommitteeAcronyms(c.name))'),
    'printCommitteesRegister must render committee names via formatCommitteeAcronyms'
  );

  // DTC & DUE in existing committee label
  const formattedDtcDue = formatCommitteeAcronyms('کمیته دارو و درمان (DTC/DUE)');
  assert.ok(formattedDtcDue.includes('کمیته دارو و درمان'), 'original committee name must remain intact');
  assert.ok(formattedDtcDue.includes('DTC (کمیته دارو و درمان)'), 'DTC must have Persian explanation');
  assert.ok(formattedDtcDue.includes('DUE (ارزیابی مصرف دارو)'), 'DUE must have Persian explanation');

  // Sentinel acronym
  const formattedSentinel = formatCommitteeAcronyms('کمیته بررسی رویداد Sentinel');
  assert.ok(
    formattedSentinel.includes('Sentinel (رویدادهای جدی و غیرمنتظره ایمنی بیمار)'),
    'Sentinel must have Persian explanation'
  );

  // Idempotent (does not duplicate explanations)
  assert.equal(formatCommitteeAcronyms(formattedDtcDue), formattedDtcDue);
  assert.equal(formatCommitteeAcronyms(formattedSentinel), formattedSentinel);

  // Non-acronym committee names remain unchanged
  assert.equal(formatCommitteeAcronyms('کنترل عفونت'), 'کنترل عفونت');
  assert.equal(formatCommitteeAcronyms('پایش و سنجش کیفیت'), 'پایش و سنجش کیفیت');
  assert.equal(formatCommitteeAcronyms(''), '');
  assert.equal(formatCommitteeAcronyms(null), '');

  // Seed data remains untouched (no committee renamed)
  const seedSrc = fs.readFileSync(SEED_MD3_PATH, 'utf8');
  assert.ok(
    seedSrc.includes('["کمیته دارو و درمان (DTC/DUE)","pharmacy","ماهانه"]'),
    'seed-md3-final.js committee name must not be modified'
  );
});
