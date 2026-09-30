'use strict';

// The review inbox polls Crucible's `toReview` filter and turns the answer into
// the toolbar badge. These pin what each setting value and each kind of answer
// becomes — the badge itself has no automated UI test.
const test = require('node:test');
const assert = require('node:assert');

const reviewInbox = require('../src/review-inbox.js');
const { loadBackground } = require('./helpers/load-background.js');

const FISHEYE = 'https://fisheye.example.com';

test('the inbox is on unless the user turned it off', () => {
  assert.strictEqual(reviewInbox.isEnabled(undefined), true);
  assert.strictEqual(reviewInbox.isEnabled(true), true);
  assert.strictEqual(reviewInbox.isEnabled(false), false);
});

test('only the dropdown choices are honored as an interval', () => {
  assert.deepStrictEqual(reviewInbox.INTERVAL_OPTIONS, [3, 5, 10, 30]);
  assert.strictEqual(reviewInbox.normalizeInterval(3), 3);
  assert.strictEqual(reviewInbox.normalizeInterval('10'), 10);
  assert.strictEqual(reviewInbox.normalizeInterval(30), 30);
  // A value synced from another build must not poll at an arbitrary rate.
  assert.strictEqual(reviewInbox.normalizeInterval(undefined), 5);
  assert.strictEqual(reviewInbox.normalizeInterval(1), 5);
  assert.strictEqual(reviewInbox.normalizeInterval(7), 5);
  assert.strictEqual(reviewInbox.normalizeInterval('fast'), 5);
});

test('the count comes from reviewData, and anything else is unreadable', () => {
  assert.strictEqual(reviewInbox.countToReview({ reviewData: [{}, {}, {}] }), 3);
  assert.strictEqual(reviewInbox.countToReview({ reviewData: [] }), 0);
  assert.strictEqual(reviewInbox.countToReview({}), null);
  assert.strictEqual(reviewInbox.countToReview(null), null);
  assert.strictEqual(reviewInbox.countToReview({ reviewData: 'nope' }), null);
});

test('the badge shows one digit and caps at 9+', () => {
  const red = reviewInbox.BADGE_COLOR_COUNT;
  assert.deepStrictEqual(reviewInbox.badgeFor({ status: 'ok', count: 1 }), { text: '1', color: red });
  assert.deepStrictEqual(reviewInbox.badgeFor({ status: 'ok', count: 9 }), { text: '9', color: red });
  assert.deepStrictEqual(reviewInbox.badgeFor({ status: 'ok', count: 10 }), { text: '9+', color: red });
  assert.deepStrictEqual(reviewInbox.badgeFor({ status: 'ok', count: 250 }), { text: '9+', color: red });
});

test('no reviews, an error or a disabled inbox clears the badge', () => {
  assert.strictEqual(reviewInbox.badgeFor({ status: 'ok', count: 0 }).text, '');
  assert.strictEqual(reviewInbox.badgeFor({ status: 'error' }).text, '');
  assert.strictEqual(reviewInbox.badgeFor({ status: 'off' }).text, '');
  assert.strictEqual(reviewInbox.badgeFor(undefined).text, '');
});

test('a lost Fisheye session shows a grey "!"', () => {
  assert.deepStrictEqual(reviewInbox.badgeFor({ status: 'login' }), {
    text: '!',
    color: reviewInbox.BADGE_COLOR_LOGIN,
  });
});

function response({ status = 200, contentType = 'application/json', json = {} }) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => contentType },
    json: async () => json,
  };
}

// Each call gets its own background instance so stubs cannot leak between tests.
function setup({ settings = {}, fetchImpl = async () => response({}), alarm } = {}) {
  const bg = loadBackground();
  const calls = { fetch: [], badgeText: [], alarmsCreated: [], alarmsCleared: 0 };
  bg.call(
    `chrome.storage.sync = {
       get: async (keys) => Object.fromEntries(
         [].concat(keys).filter((k) => k in __settings).map((k) => [k, __settings[k]])
       ),
     };
     fetch = async (url, init) => { __calls.fetch.push({ url, init }); return __fetch(url, init); };
     chrome.action.setBadgeText = async ({ text }) => { __calls.badgeText.push(text); };
     chrome.alarms.get = async () => __alarm;
     chrome.alarms.create = async (name, info) => { __calls.alarmsCreated.push({ name, info }); };
     chrome.alarms.clear = async () => { __calls.alarmsCleared += 1; return true; };`,
    {
      __settings: { 'fishhook.fisheyeBaseUrl': FISHEYE, ...settings },
      __fetch: fetchImpl,
      __calls: calls,
      __alarm: alarm,
    }
  );
  return { bg, calls };
}

test('asks the toReview filter with the browser session and shows the count', async () => {
  const { bg, calls } = setup({
    fetchImpl: async () => response({ json: { reviewData: [{}, {}] } }),
  });

  const state = await bg.call('refreshReviewInbox()');

  assert.deepStrictEqual({ ...state }, { status: 'ok', count: 2 });
  assert.strictEqual(calls.fetch[0].url, `${FISHEYE}/rest-service/reviews-v1/filter/toReview`);
  assert.strictEqual(calls.fetch[0].init.credentials, 'include');
  assert.deepStrictEqual(calls.badgeText, ['2']);
});

test('a 401 and a login-page redirect both read as a lost session', async () => {
  for (const answer of [
    response({ status: 401 }),
    response({ status: 200, contentType: 'text/html;charset=UTF-8' }),
  ]) {
    const { bg, calls } = setup({ fetchImpl: async () => answer });
    const state = await bg.call('refreshReviewInbox()');
    assert.strictEqual(state.status, 'login');
    assert.deepStrictEqual(calls.badgeText, ['!']);
  }
});

test('an unreachable Fisheye clears the badge instead of keeping a stale count', async () => {
  const { bg, calls } = setup({
    fetchImpl: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  const state = await bg.call('refreshReviewInbox()');
  assert.strictEqual(state.status, 'error');
  assert.deepStrictEqual(calls.badgeText, ['']);
});

test('turned off or without a Fisheye URL, nothing is fetched and the alarm goes', async () => {
  for (const settings of [
    { 'fishhook.reviewInbox': false },
    { 'fishhook.fisheyeBaseUrl': '' },
  ]) {
    const { bg, calls } = setup({ settings });
    const state = await bg.call('refreshReviewInbox()');
    assert.strictEqual(state.status, 'off');
    assert.strictEqual(calls.fetch.length, 0);
    assert.strictEqual(calls.alarmsCleared, 1);
    assert.deepStrictEqual(calls.badgeText, ['']);
  }
});

test('the alarm follows the chosen interval and is not reset on every wake', async () => {
  const fresh = setup({ settings: { 'fishhook.reviewInboxIntervalMinutes': 10 } });
  await fresh.bg.call('refreshReviewInbox()');
  assert.strictEqual(fresh.calls.alarmsCreated.length, 1);
  assert.strictEqual(fresh.calls.alarmsCreated[0].info.periodInMinutes, 10);

  // Recreating an existing alarm would push the next check back each time the
  // service worker wakes for something else.
  const same = setup({
    settings: { 'fishhook.reviewInboxIntervalMinutes': 10 },
    alarm: { name: 'fishhook.reviewInbox', periodInMinutes: 10 },
  });
  await same.bg.call('refreshReviewInbox()');
  assert.strictEqual(same.calls.alarmsCreated.length, 0);

  const changed = setup({
    settings: { 'fishhook.reviewInboxIntervalMinutes': 3 },
    alarm: { name: 'fishhook.reviewInbox', periodInMinutes: 10 },
  });
  await changed.bg.call('refreshReviewInbox()');
  assert.strictEqual(changed.calls.alarmsCreated[0].info.periodInMinutes, 3);
});

test('only a Fisheye page load triggers an early refresh, at most every 30s', async () => {
  const { bg, calls } = setup({
    fetchImpl: async () => response({ json: { reviewData: [] } }),
  });

  await bg.call('onTabUpdatedForReviewInbox("https://jira.example.com/browse/GS-12345")');
  assert.strictEqual(calls.fetch.length, 0);

  await bg.call(`onTabUpdatedForReviewInbox("${FISHEYE}/cru/CR-1")`);
  assert.strictEqual(calls.fetch.length, 1);

  await bg.call(`onTabUpdatedForReviewInbox("${FISHEYE}/cru/CR-2")`);
  assert.strictEqual(calls.fetch.length, 1, 'a second load inside 30s is throttled');
});
