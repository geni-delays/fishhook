// Jira issue key extraction from a tab URL.
//
// The Fisheye side digs the key out of the review title, but a Jira tab already
// carries it in the address bar - `/browse/KEY`, `?selectedIssue=KEY`, a board
// or queue path ending in the key. Reading the URL avoids depending on Jira
// Cloud's DOM, which is React-rendered and rearranges often.
//
// The Fisheye content script also uses it as a fallback: a review whose title
// has no key may still link the Jira issue in its Objectives body.
//
// Loaded by popup/popup.html and the content scripts via <script>/manifest, and
// by test/ via require().
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishHookIssueKey = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  // Two letters before the dash, digits of any length after it - the same shape
  // `content/issue-link.js` and `content/fisheye-content.js` use. Anything
  // looser also matches acronyms like UTF-8 and SHA-256.
  const ISSUE_KEY_RE = /^[A-Z]{2}-\d+$/;
  // Query params Jira uses to point at an issue while the path shows a board.
  const ISSUE_QUERY_KEYS = ['selectedIssue', 'issueKey', 'selectedissue'];

  function normalizeKey(raw) {
    const value = String(raw == null ? '' : raw).trim().toUpperCase();
    return ISSUE_KEY_RE.test(value) ? value : '';
  }

  function looksLikeIssueKey(raw) {
    return normalizeKey(raw) !== '';
  }

  function normalizeBaseUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const url = new URL(withScheme);
      if (!url.hostname || !/^https?:$/.test(url.protocol)) return null;
      return url;
    } catch (_) {
      return null;
    }
  }

  function parseJiraIssueKeyFromUrl(rawUrl) {
    let url;
    try {
      url = new URL(String(rawUrl || ''));
    } catch (_) {
      return '';
    }

    for (const param of ISSUE_QUERY_KEYS) {
      const fromQuery = normalizeKey(url.searchParams.get(param));
      if (fromQuery) return fromQuery;
    }

    const segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);

    const browseIndex = segments.findIndex((segment) => segment.toLowerCase() === 'browse');
    if (browseIndex !== -1) {
      const fromBrowse = normalizeKey(segments[browseIndex + 1]);
      if (fromBrowse) return fromBrowse;
    }

    // Board, backlog and service-desk queue URLs end in the issue key. Scan from
    // the back so a project key sitting earlier in the path never wins.
    for (let index = segments.length - 1; index >= 0; index -= 1) {
      const fromPath = normalizeKey(segments[index]);
      if (fromPath) return fromPath;
    }

    // Cloud keeps the issue in the fragment on a few legacy board routes.
    const fromHash = normalizeKey(String(url.hash || '').replace(/^#/, '').split(/[/?&]/).pop());
    return fromHash;
  }

  // The background fetch always targets the configured Jira host, so a key read
  // from some other Jira instance would silently query the wrong server.
  function isSameOrigin(rawUrl, rawBaseUrl) {
    const base = normalizeBaseUrl(rawBaseUrl);
    if (!base) return false;
    try {
      return new URL(String(rawUrl || '')).origin === base.origin;
    } catch (_) {
      return false;
    }
  }

  // Bare URLs typed into a review body. Stops at whitespace, quotes and brackets
  // so a URL wrapped in `(...)` or `<...>` does not swallow the closing mark.
  const URL_IN_TEXT_RE = /https?:\/\/[^\s"'<>()[\]{}]+/gi;

  function findUrlsInText(raw) {
    const text = String(raw == null ? '' : raw);
    return Array.from(text.matchAll(URL_IN_TEXT_RE), (match) =>
      // Sentence punctuation right after a URL belongs to the sentence.
      match[0].replace(/[.,;:!?]+$/, '')
    );
  }

  // First issue key among `urls` that points at the configured Jira. Links to any
  // other host - a second Jira, Fisheye itself - are skipped, for the same reason
  // as `isSameOrigin`: the fetch always goes to the configured Jira.
  function pickJiraIssueKeyFromUrls(urls, rawBaseUrl) {
    if (!normalizeBaseUrl(rawBaseUrl)) return '';
    for (const url of urls || []) {
      if (!isSameOrigin(url, rawBaseUrl)) continue;
      const key = parseJiraIssueKeyFromUrl(url);
      if (key) return key;
    }
    return '';
  }

  return {
    looksLikeIssueKey,
    parseJiraIssueKeyFromUrl,
    isSameOrigin,
    findUrlsInText,
    pickJiraIssueKeyFromUrls,
  };
});
