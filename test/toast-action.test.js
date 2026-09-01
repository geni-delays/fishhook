'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { loadContentScript } = require('./helpers/load-content-script.js');

const win = loadContentScript('content/toast-action.js');
const { isLoginError, resolveLoginUrl } = win.FishHookToastAction;

const BASE = 'https://jira.example.com';

test('treats both Jira auth errors as login errors', () => {
  assert.strictEqual(isLoginError('JIRA_LOGIN_REQUIRED'), true);
  assert.strictEqual(isLoginError('JIRA_PERMISSION_REQUIRED'), true);
  assert.strictEqual(isLoginError('JIRA_URL_NOT_CONFIGURED'), false);
  assert.strictEqual(isLoginError(undefined), false);
});

test('links to the issue URL when the fetch reported one', () => {
  const result = {
    error: 'JIRA_LOGIN_REQUIRED',
    issueUrl: 'https://jira.example.com/browse/GS-12345',
  };
  assert.strictEqual(resolveLoginUrl(result, BASE), 'https://jira.example.com/browse/GS-12345');
});

test('falls back to the configured base URL when there is no issue URL', () => {
  assert.strictEqual(resolveLoginUrl({ error: 'JIRA_LOGIN_REQUIRED' }, BASE), `${BASE}/`);
});

test('offers no link for errors that are not about login', () => {
  assert.strictEqual(resolveLoginUrl({ error: 'JIRA_URL_NOT_CONFIGURED' }, BASE), null);
  assert.strictEqual(resolveLoginUrl({ error: 'HTTP_500', issueUrl: BASE }, BASE), null);
  assert.strictEqual(resolveLoginUrl(null, BASE), null);
});

test('rejects non-http(s) and unparseable URLs so the toast never opens them', () => {
  const withIssueUrl = (issueUrl, base) => resolveLoginUrl({ error: 'JIRA_LOGIN_REQUIRED', issueUrl }, base);
  assert.strictEqual(withIssueUrl('javascript:alert(1)', ''), null);
  assert.strictEqual(withIssueUrl('data:text/html,<b>x</b>', ''), null);
  assert.strictEqual(withIssueUrl('/browse/GS-1', ''), null);
  assert.strictEqual(withIssueUrl('', 'not a url'), null);
  // A bad issue URL still falls back to a usable base URL.
  assert.strictEqual(withIssueUrl('javascript:alert(1)', BASE), `${BASE}/`);
});
