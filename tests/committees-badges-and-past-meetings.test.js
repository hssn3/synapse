'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const DANA_MSG_PATH = path.join(ROOT, 'public/js/views/collaboration/dana-messages.js');
const COMMITTEES_VIEW_PATH = path.join(ROOT, 'public/js/views/collaboration/committees-view.js');
const SEED_COMMITTEES_PATH = path.join(ROOT, 'database/seed-committees.js');

function createSandbox(overrides = {}) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
    comMeetings: { innerHTML: '' },
    comDetail: { innerHTML: '' },
  };
  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    S: { user: { permissions: ['manage_committees', 'create_committee_minutes'] }, year: 1405 },
    MSG: { colleagues: [{ id: 'u1', full_name: 'کاربر تست', department: 'کیفیت' }] },
    fa: (n) => String(n),
    esc: (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;'),
    ic: () => '',
    faDateISO: (s) => s || '',
    todayISO: () => '2026-12-29',
    todayJalali: () => ({ jy: 1405, jm: 10, jd: 8 }),
    toJalali: () => ({ jy: 1405, jm: 10, jd: 8 }),
    MAX_JYEAR: 1410,
    MIN_JYEAR: 1400,
    JMONTHS: ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'],
    jalaliDaysInMonth: (_jy, jm) => (jm <= 6 ? 31 : jm <= 11 ? 30 : 29),
    toast: () => {},
    API: {
      committees: async () => ({ committees: [] }),
      meetingRooms: async () => ({ rooms: [{ id: 'r1', name: 'سالن جلسات', capacity: 20 }] }),
      colleagues: async () => ({ users: [{ id: 'u1', full_name: 'کاربر تست' }] }),
      committeeMeetings: async () => ({ meetings: [] }),
    },
    ...overrides,
  };
  return { dom, sandbox };
}

test('committees header counts and card type badges share one truthful source across all 24 sample committees and subsets', async () => {
  const { COMMITTEES: SEED_STD } = require(SEED_COMMITTEES_PATH);
  assert.equal(SEED_STD.length, 17, 'seed-committees.js defines 17 standard mandatory committees');

  const extraCommittees = [
    { id: 'ex-1', name: 'احیاء نوزادان', committee_type: 'neonatal_resuscitation', meeting_frequency: 'فصلی' },
    { id: 'ex-2', name: 'مرگ پریناتال', committee_type: 'perinatal_mortality', meeting_frequency: 'فصلی' },
    { id: 'ex-3', name: 'مرگ‌ومیر کودکان ۱ تا ۵۹ ماهه', committee_type: 'child_mortality', meeting_frequency: 'فصلی' },
    { id: 'ex-4', name: 'کارگروه آموزش به بیمار', committee_type: 'education', meeting_frequency: 'فصلی' },
    { id: 'ex-5', name: 'کارگروه‌های ۱/۲/۳ اعتباربخشی', committee_type: 'accreditation', meeting_frequency: 'ماهانه' },
    { id: 'ex-6', name: 'کمیته دارو و درمان (DTC/DUE)', committee_type: 'pharmacy', meeting_frequency: 'ماهانه' },
    { id: 'ex-7', name: 'کمیته هموویژلانس', committee_type: 'blood', meeting_frequency: 'فصلی' },
  ];

  const all24 = [
    ...SEED_STD.map((c, idx) => ({
      id: `std-${idx + 1}`,
      name: c.name,
      committee_type: c.type,
      meeting_frequency: c.freq,
      theme_color: c.color,
      meetings_count: 1,
    })),
    ...extraCommittees.map((c) => ({ ...c, theme_color: '#d4af5a', meetings_count: 0 })),
  ];
  const snapshot24 = JSON.parse(JSON.stringify(all24));

  let activeCommittees = all24;
  const { dom, sandbox } = createSandbox({
    API: {
      committees: async () => ({ committees: activeCommittees }),
    },
  });
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(DANA_MSG_PATH, 'utf8'), ctx, { filename: 'dana-messages.js' });

  await ctx.renderCommittees();
  const html24 = dom.content.innerHTML;

  // Header summary must match exact counts derived from COMS
  assert.ok(html24.includes('24 کمیتهٔ مصوب مرکز (17 الزامی استاندارد · 7 افزودهٔ مرکز)'), 'header must show dynamic 24 / 17 / 7 counts');

  // Every card must have a visible com-kind-badge matching the header counts (zero unlabeled cards)
  const mandatoryBadges = html24.match(/class="bdg b1 com-kind-badge" data-committee-kind="mandatory">الزامی استاندارد<\/span>/g) || [];
  const addedBadges = html24.match(/class="bdg b2 com-kind-badge" data-committee-kind="added">افزودهٔ مرکز<\/span>/g) || [];
  const totalCards = html24.match(/class="ccard g"/g) || [];

  assert.equal(totalCards.length, 24);
  assert.equal(mandatoryBadges.length, 17, 'all 17 standard mandatory committee cards must carry the mandatory badge');
  assert.equal(addedBadges.length, 7, 'all 7 added committee cards must carry the added badge');
  assert.equal(mandatoryBadges.length + addedBadges.length, totalCards.length, 'no committee card may be left unlabeled');
  assert.deepEqual(all24, snapshot24, 'rendering must not mutate committee data');

  // Dynamic subset test: 3 mandatory + 2 added (one with null committee_type) — header must NOT hardcode 17
  const subset = [
    { id: 's1', name: 'کنترل عفونت', committee_type: 'infection_control', meeting_frequency: 'ماهانه' },
    { id: 's2', name: 'پایش و سنجش کیفیت', committee_type: 'quality', meeting_frequency: 'ماهانه' },
    { id: 's3', name: 'اورژانس بیمارستانی', committee_type: 'emergency', meeting_frequency: 'ماهانه' },
    { id: 'a1', name: 'کمیته اختصاصی تست بدون نوع', committee_type: null, meeting_frequency: 'فصلی' },
    { id: 'a2', name: 'کمیته هموویژلانس', committee_type: 'blood', meeting_frequency: 'فصلی' },
  ];
  const snapshotSub = JSON.parse(JSON.stringify(subset));
  activeCommittees = subset;
  await ctx.renderCommittees();
  const htmlSub = dom.content.innerHTML;

  assert.ok(htmlSub.includes('5 کمیتهٔ مصوب مرکز (3 الزامی استاندارد · 2 افزودهٔ مرکز)'), 'header must reflect real subset counts, not hardcoded 17');
  assert.ok(!htmlSub.includes('۱۷ کمیتهٔ الزامی'), 'must not contain hardcoded Persian 17');
  assert.ok(htmlSub.includes('علاوه بر 3 کمیتهٔ الزامی استاندارد و 2 کمیتهٔ افزودهٔ فعلی'), 'add-committee subtitle must reflect dynamic counts');
  assert.equal((htmlSub.match(/data-committee-kind="mandatory">الزامی استاندارد<\/span>/g) || []).length, 3);
  assert.equal((htmlSub.match(/data-committee-kind="added">افزودهٔ مرکز<\/span>/g) || []).length, 2);
  assert.deepEqual(subset, snapshotSub, 'subset committee records must not be mutated or given fabricated committee_type');
});

test('past scheduled committee meetings show honest past-due status without cancel button, while today/future remain cancellable', async () => {
  const meetingsFixture = [
    {
      id: 'm-past-1',
      event_date: '2026-03-29', // ۱۴۰۵/۰۱/۰۹
      start_time: '10:00',
      end_time: '11:30',
      room_name: 'سالن جلسات ۱',
      title: 'جلسه فروردین ۱۴۰۵',
    },
    {
      id: 'm-past-2',
      event_date: '2026-05-25', // ۱۴۰۵/۰۳/۰۴
      start_time: '09:00',
      end_time: '10:30',
      room_name: 'سالن جلسات ۲',
      title: 'جلسه خرداد ۱۴۰۵',
    },
    {
      id: 'm-today',
      event_date: '2026-12-29',
      start_time: '11:00',
      end_time: '12:00',
      room_name: 'سالن جلسات ۱',
      title: 'جلسه امروز',
    },
    {
      id: 'm-future',
      event_date: '2027-01-15',
      start_time: '13:00',
      end_time: '14:30',
      room_name: 'سالن جلسات ۲',
      title: 'جلسه آینده',
    },
  ];
  const snapshotMeetings = JSON.parse(JSON.stringify(meetingsFixture));

  const { dom, sandbox } = createSandbox({
    todayISO: () => '2026-12-29',
    API: {
      meetingRooms: async () => ({ rooms: [{ id: 'r1', name: 'سالن جلسات ۱', capacity: 20 }] }),
      colleagues: async () => ({ users: [{ id: 'u1', full_name: 'کاربر تست' }] }),
      committeeMeetings: async () => ({ meetings: meetingsFixture }),
    },
  });

  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(COMMITTEES_VIEW_PATH, 'utf8'), ctx, { filename: 'committees-view.js' });
  await ctx.loadCommitteeMeetings('com-test-1');

  const html = dom.comMeetings.innerHTML;
  const rowFor = (title) => {
    const idx = html.indexOf(title);
    assert.notEqual(idx, -1, `Row for "${title}" must exist`);
    const start = html.lastIndexOf('<tr', idx);
    const end = html.indexOf('</tr>', idx);
    return html.slice(start, end + 5);
  };

  for (const pastTitle of ['جلسه فروردین ۱۴۰۵', 'جلسه خرداد ۱۴۰۵']) {
    const row = rowFor(pastTitle);
    assert.ok(row.includes('data-meeting-state="past_pending"'), `${pastTitle} must be tagged as past_pending`);
    assert.ok(row.includes('موعد گذشته — نیازمند تعیین تکلیف'), `${pastTitle} must display honest past-due status label`);
    assert.ok(!row.includes('برنامه‌ریزی‌شده'), `${pastTitle} must NOT be labeled as scheduled`);
    assert.ok(!row.includes('پیش‌رو'), `${pastTitle} must NOT be labeled as upcoming`);
    assert.ok(!row.includes('cancelMeeting('), `${pastTitle} must NOT have a cancel button`);
  }

  const todayRow = rowFor('جلسه امروز');
  assert.ok(todayRow.includes('امروز — برنامه‌ریزی‌شده'));
  assert.ok(todayRow.includes("cancelMeeting('m-today','com-test-1')"), 'today meeting may still be cancelled');

  const futureRow = rowFor('جلسه آینده');
  assert.ok(futureRow.includes('پیش‌رو — برنامه‌ریزی‌شده'));
  assert.ok(futureRow.includes("cancelMeeting('m-future','com-test-1')"), 'future meeting may still be cancelled');

  assert.deepEqual(meetingsFixture, snapshotMeetings, 'display logic must not mutate stored meeting rows');
});
