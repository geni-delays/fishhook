// Which items the toolbar popup shows. The options page owns the toggles and
// popup.js renders the result; this module only decides what the stored values
// mean, so both read them the same way and the rules can be tested without a
// browser.
//
// Loaded by popup.html and options.html via a script tag and by test/ via
// require().
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishHookPopupMenu = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  const STORAGE_KEYS = {
    shortcuts: 'fishhook.popupShowShortcuts',
    copyIssue: 'fishhook.popupShowCopyIssue',
    descriptionPreview: 'fishhook.popupShowDescriptionPreview',
  };
  const JIRA_URL_STORAGE_KEY = 'fishhook.jiraBaseUrl';
  const FISHEYE_URL_STORAGE_KEY = 'fishhook.fisheyeBaseUrl';

  // What an absent value means. The shortcuts are on: they cost nothing until
  // a path is saved. Preview and copy are off: they only work on a Fisheye
  // review or a Jira issue, and a new install should not open onto buttons
  // that fail everywhere else.
  const DEFAULTS = {
    shortcuts: true,
    copyIssue: false,
    descriptionPreview: false,
  };

  // Only a stored boolean overrides the default; anything else synced from
  // another build reads as never set.
  function isEnabled(name, raw) {
    return typeof raw === 'boolean' ? raw : DEFAULTS[name] === true;
  }

  // The stored base URL came through the options page's validation, but sync
  // storage can carry a value from another build. Only an http(s) URL becomes
  // a tab; anything else drops the button instead of opening something odd.
  function toShortcutUrl(raw) {
    const value = String(raw || '').trim();
    if (!value) return '';
    try {
      const url = new URL(value);
      return /^https?:$/.test(url.protocol) ? url.toString() : '';
    } catch (_) {
      return '';
    }
  }

  // A shortcut without a configured URL has nowhere to go, so it is left out
  // rather than shown disabled; with both missing the row disappears.
  function resolve(data) {
    const stored = data || {};
    const shortcuts = [];
    if (isEnabled('shortcuts', stored[STORAGE_KEYS.shortcuts])) {
      const jiraUrl = toShortcutUrl(stored[JIRA_URL_STORAGE_KEY]);
      const fisheyeUrl = toShortcutUrl(stored[FISHEYE_URL_STORAGE_KEY]);
      if (jiraUrl) shortcuts.push({ id: 'jira', url: jiraUrl });
      if (fisheyeUrl) shortcuts.push({ id: 'fisheye', url: fisheyeUrl });
    }
    return {
      shortcuts,
      copyIssue: isEnabled('copyIssue', stored[STORAGE_KEYS.copyIssue]),
      descriptionPreview: isEnabled('descriptionPreview', stored[STORAGE_KEYS.descriptionPreview]),
    };
  }

  // Everything resolve() reads, for a single storage.get().
  const READ_KEYS = [...Object.values(STORAGE_KEYS), JIRA_URL_STORAGE_KEY, FISHEYE_URL_STORAGE_KEY];

  return {
    STORAGE_KEYS,
    DEFAULTS,
    READ_KEYS,
    isEnabled,
    toShortcutUrl,
    resolve,
  };
});
