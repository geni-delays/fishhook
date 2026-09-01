'use strict';

// Decides whether a fetch error deserves a "log in to Jira" link on the toast,
// and which URL that link should point at. Kept free of DOM access so the rules
// (which errors count, which URLs are safe to open) can be tested directly.
(function () {
  'use strict';

  const LOGIN_ERRORS = ['JIRA_LOGIN_REQUIRED', 'JIRA_PERMISSION_REQUIRED'];

  function isLoginError(error) {
    return LOGIN_ERRORS.includes(String(error || ''));
  }

  // Only http(s) survives: the URL ends up in an href that opens a new tab, and
  // the base URL comes from user settings.
  function safeHttpUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return null;
    try {
      const url = new URL(raw);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      return url.href;
    } catch (_) {
      return null;
    }
  }

  // Jira redirects an unauthenticated browser to its own login page and returns
  // to the requested address afterwards, so the issue URL is a better target
  // than a guessed login path. The configured base URL is the fallback for the
  // error paths that carry no issue URL.
  function resolveLoginUrl(result, jiraBaseUrl) {
    if (!result || !isLoginError(result.error)) return null;
    return safeHttpUrl(result.issueUrl) || safeHttpUrl(jiraBaseUrl);
  }

  window.FishHookToastAction = { isLoginError, resolveLoginUrl };
})();
