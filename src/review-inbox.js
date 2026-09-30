// The Fisheye review inbox: how many reviews are waiting on the current user,
// shown as a badge on the toolbar icon. background.js owns the polling (alarms,
// fetch, chrome.action); this module only decides what a stored setting or a
// Crucible response means, so both can be tested without a browser.
//
// Loaded by background.js via importScripts(), by options.html via a script tag
// and by test/ via require().
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishHookReviewInbox = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  const ENABLED_STORAGE_KEY = 'fishhook.reviewInbox';
  const INTERVAL_STORAGE_KEY = 'fishhook.reviewInboxIntervalMinutes';
  const ALARM_NAME = 'fishhook.reviewInbox';
  // Crucible's built-in filter: reviews where the current user is a reviewer and
  // has not marked the review complete yet.
  const TO_REVIEW_PATH = '/rest-service/reviews-v1/filter/toReview';

  const INTERVAL_OPTIONS = [3, 5, 10, 30];
  const DEFAULT_INTERVAL_MINUTES = 5;

  const BADGE_COLOR_COUNT = '#DE350B';
  const BADGE_COLOR_LOGIN = '#6B778C';
  // The badge fits about four characters, but a single digit keeps it small
  // enough not to hide the icon. Past nine the exact number stops mattering.
  const MAX_BADGE_COUNT = 9;

  // Default on: an absent value means the user never touched the setting, and
  // anyone who configured a Fisheye URL wants to know about waiting reviews.
  function isEnabled(raw) {
    return raw !== false;
  }

  // A value synced from another build may not be one of the dropdown's choices;
  // it falls back to the default rather than polling at an arbitrary rate.
  function normalizeInterval(raw) {
    const value = Number(raw);
    return INTERVAL_OPTIONS.includes(value) ? value : DEFAULT_INTERVAL_MINUTES;
  }

  // `null` means the body is not the filter response at all — the caller treats
  // that like any other unreadable answer instead of showing zero.
  function countToReview(json) {
    const reviews = json?.reviewData;
    return Array.isArray(reviews) ? reviews.length : null;
  }

  // state: { status: 'ok', count } | { status: 'login' } | anything else.
  // An error or a disabled inbox clears the badge: a stale number would claim
  // reviews that may already be done.
  function badgeFor(state) {
    if (state?.status === 'login') return { text: '!', color: BADGE_COLOR_LOGIN };
    if (state?.status !== 'ok') return { text: '', color: BADGE_COLOR_COUNT };
    const count = Number(state.count);
    if (!Number.isFinite(count) || count <= 0) return { text: '', color: BADGE_COLOR_COUNT };
    const text = count > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : String(Math.floor(count));
    return { text, color: BADGE_COLOR_COUNT };
  }

  return {
    ENABLED_STORAGE_KEY,
    INTERVAL_STORAGE_KEY,
    ALARM_NAME,
    TO_REVIEW_PATH,
    INTERVAL_OPTIONS,
    DEFAULT_INTERVAL_MINUTES,
    BADGE_COLOR_COUNT,
    BADGE_COLOR_LOGIN,
    isEnabled,
    normalizeInterval,
    countToReview,
    badgeFor,
  };
});
