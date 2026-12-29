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
  const snippet = src.slice(start, end)
    + '\nthis.formatCommitteeAcronyms = formatCommitteeAcronyms;'
    + '\nthis.committeeSimilarSubtitle = committeeSimilarSubtitle;'
    + '\nthis.renderCommitteesGlossaryHtml = renderCommitteesGlossaryHtml;'
    + '\nthis.hasSimilarCommittees = hasSimilarCommittees;';
  const ctx = {};
  vm.runInNewContext(snippet, ctx);
  assert.equal(typeof ctx.formatCommitteeAcronyms, 'function');
  assert.equal(typeof ctx.committeeSimilarSubtitle, 'function');
  assert.equal(typeof ctx.renderCommitteesGlossaryHtml, 'function');
  return {
    src,
    formatCommitteeAcronyms: ctx.formatCommitteeAcronyms,
    committeeSimilarSubtitle: ctx.committeeSimilarSubtitle,
    renderCommitteesGlossaryHtml: ctx.renderCommitteesGlossaryHtml,
    hasSimilarCommittees: ctx.hasSimilarCommittees,
  };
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

test('committees page displays visible Sentinel, DTC, and DUE glossary above the list', () => {
  const { src, renderCommitteesGlossaryHtml } = loadFormatter();

  assert.ok(
    src.includes('${renderCommitteesGlossaryHtml(COMS)}'),
    'drawCommittees must render visible glossary block above the committees list'
  );

  const sampleComs = [
    { id: '1', name: 'دارو و تجهیزات پزشکی', committee_type: 'pharmacy_equipment', access_code: '51' },
    { id: '2', name: 'کمیته دارو و درمان (DTC/DUE)', committee_type: 'pharmacy', access_code: null },
  ];
  const html = renderCommitteesGlossaryHtml(sampleComs);
  assert.ok(html.includes('id="comGlossary"'), 'glossary container id must exist');
  assert.ok(html.includes('Sentinel (سنتینل)'), 'Sentinel label must appear in glossary');
  assert.ok(
    html.includes('رویدادهای جدی و غیرمنتظره ایمنی بیمار'),
    'Sentinel Persian explanation must appear visibly in glossary even if no committee name contains Sentinel'
  );
  assert.ok(html.includes('DTC') && html.includes('کمیته دارو و درمان'), 'DTC explanation must appear');
  assert.ok(html.includes('DUE') && html.includes('ارزیابی مصرف دارو'), 'DUE explanation must appear');
  assert.ok(
    html.includes('کمیته‌های جداگانهٔ مصوب مرکز'),
    'general distinguishing note must appear when similar-named committees exist'
  );

  // Without similar-named committees, Sentinel glossary still shows, without redundant similar-name note
  const singleHtml = renderCommitteesGlossaryHtml([
    { id: '9', name: 'کنترل عفونت', committee_type: 'infection_control' },
  ]);
  assert.ok(singleHtml.includes('رویدادهای جدی و غیرمنتظره ایمنی بیمار'));
  assert.ok(!singleHtml.includes('com-similar-note'));
});

test('similar-named committee cards get distinguishing Persian subtitles from existing fields without mutating data', () => {
  const { src, committeeSimilarSubtitle } = loadFormatter();

  assert.ok(
    src.includes('committeeSimilarSubtitle(c,COMS)'),
    'drawCommittees must wire committeeSimilarSubtitle into committee cards'
  );
  assert.ok(
    src.includes('class="com-card-sub"'),
    'card subtitle element must be rendered when subtitle is non-empty'
  );

  const committees = [
    // Drug/equipment group
    { id: 'd1', name: 'دارو و تجهیزات پزشکی', committee_type: 'pharmacy_equipment', access_code: '51' },
    { id: 'd2', name: 'اقتصاد درمان دارو و تجهیزات پزشکی', committee_type: 'pharmacoeconomics', access_code: '9h' },
    { id: 'd3', name: 'کمیته دارو و درمان (DTC/DUE)', committee_type: 'pharmacy', access_code: null },
    // Patient education group
    { id: 'e1', name: 'کارگروه آموزش به بیمار بخش‌ها', committee_type: 'patient_education', access_code: '9e' },
    { id: 'e2', name: 'کارگروه آموزش به بیمار', committee_type: 'education', access_code: null },
    // Mortality group
    { id: 'm1', name: 'مرگ‌ومیر و عارضه‌شناسی', committee_type: 'mortality_morbidity', access_code: '25' },
    { id: 'm2', name: 'مرگ پریناتال', committee_type: 'perinatal_mortality', access_code: '28' },
    { id: 'm3', name: 'مرگ‌ومیر کودکان ۱ تا ۵۹ ماهه', committee_type: 'child_mortality', access_code: '29' },
    // Unrelated committee
    { id: 'u1', name: 'کنترل عفونت', committee_type: 'infection_control', access_code: '68' },
  ];
  const snapshot = JSON.parse(JSON.stringify(committees));

  const dSubs = [committees[0], committees[1], committees[2]].map((c) => committeeSimilarSubtitle(c, committees));
  assert.equal(new Set(dSubs).size, 3, 'all 3 drug/equipment committees must have distinct subtitles');
  assert.ok(dSubs[0].includes('کمیتهٔ الزامی استاندارد') && dSubs[0].includes('51'));
  assert.ok(dSubs[1].includes('اقتصاد درمان') && dSubs[1].includes('9h'));
  assert.ok(dSubs[2].includes('کمیتهٔ افزودهٔ مرکز') && dSubs[2].includes('دارو و درمان'));

  const eSubs = [committees[3], committees[4]].map((c) => committeeSimilarSubtitle(c, committees));
  assert.equal(new Set(eSubs).size, 2, 'both patient education committees must have distinct subtitles');
  assert.ok(eSubs[0].includes('کمیتهٔ الزامی استاندارد') && eSubs[0].includes('9e'));
  assert.ok(eSubs[1].includes('کمیتهٔ افزودهٔ مرکز'));

  const mSubs = [committees[5], committees[6], committees[7]].map((c) => committeeSimilarSubtitle(c, committees));
  assert.equal(new Set(mSubs).size, 3, 'all 3 mortality committees must have distinct subtitles');
  assert.ok(mSubs[0].includes('کمیتهٔ الزامی استاندارد') && mSubs[0].includes('25'));
  assert.ok(mSubs[1].includes('مرگ پریناتال') && mSubs[1].includes('28'));
  assert.ok(mSubs[2].includes('مرگ‌ومیر کودکان') && mSubs[2].includes('29'));

  // Unrelated committee receives no clutter subtitle
  assert.equal(committeeSimilarSubtitle(committees[8], committees), '');

  // Fallback when no distinguishing fields exist: general honest note (no fabricated facts)
  const genericPair = [
    { id: 'g1', name: 'کارگروه ویژه آموزش به بیمار الف', committee_type: '', access_code: '' },
    { id: 'g2', name: 'کارگروه ویژه آموزش به بیمار ب', committee_type: '', access_code: '' },
  ];
  assert.equal(committeeSimilarSubtitle(genericPair[0], genericPair), 'کمیتهٔ جداگانهٔ مصوب مرکز');

  // Existing description field is surfaced when present
  const withDesc = [
    { id: 'x1', name: 'کارگروه آموزش به بیمار سرپایی', description: 'پایش آموزش ترخیص درمانگاه' },
    { id: 'x2', name: 'کارگروه آموزش به بیمار بستری', description: 'پایش آموزش بخش‌های بستری' },
  ];
  assert.ok(committeeSimilarSubtitle(withDesc[0], withDesc).includes('پایش آموزش ترخیص درمانگاه'));

  // Zero mutation of committee records
  assert.deepEqual(committees, snapshot);
});
