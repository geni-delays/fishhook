'use strict';

// A Jira host that never answers (wrong URL, VPN down, connection refused) used
// to come back as DESCRIPTION_NOT_FOUND, which sends the user looking for a
// missing description instead of a broken connection. These pin the error codes
// fetchJiraIssue reports for each kind of failure.
const test = require('node:test');
const assert = require('node:assert');

const { loadBackground } = require('./helpers/load-background.js');

const BASE = 'https://jira.example.com';

function response({ status = 200, contentType = 'application/json', json = {} }) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => contentType },
    json: async () => json,
  };
}

// Each call gets its own background instance so the stubbed fetch cannot leak.
async function fetchIssue(fetchImpl) {
  const bg = loadBackground();
  bg.call(
    'chrome.storage.sync = { get: async (key) => (key === "fishhook.jiraBaseUrl" ? { [key]: __base } : {}) }; fetch = __fetch;',
    { __base: BASE, __fetch: fetchImpl }
  );
  return bg.call('fetchJiraIssue("GS-7076")');
}

test('reports JIRA_UNREACHABLE when every API version fails to connect', async () => {
  let attempts = 0;
  const result = await fetchIssue(async () => {
    attempts += 1;
    throw new TypeError('Failed to fetch');
  });

  assert.strictEqual(attempts, 3, 'all three API versions should be tried');
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.error, 'JIRA_UNREACHABLE');
  // The issue URL still travels so the toast can name the host it could not reach.
  assert.strictEqual(result.issueUrl, `${BASE}/browse/GS-7076`);
});

// Jira Cloud answers an anonymous issue request with 404 rather than 401, so a
// 404 is read together with a session probe against /myself.
test('404 with no Jira session is a login error, not a missing issue', async () => {
  const seen = [];
  const result = await fetchIssue(async (url) => {
    seen.push(url);
    if (url.includes('/myself')) return response({ status: 401 });
    return response({ status: 404 });
  });

  assert.strictEqual(result.error, 'JIRA_LOGIN_REQUIRED');
  assert.strictEqual(result.issueUrl, `${BASE}/browse/GS-7076`);
  assert.ok(seen.some((url) => url.includes('/myself')), 'the session should be probed');
});

test('404 while the login page is served as HTML 200 is also a login error', async () => {
  const result = await fetchIssue(async (url) => {
    if (url.includes('/myself')) return response({ status: 200, contentType: 'text/html' });
    return response({ status: 404 });
  });

  assert.strictEqual(result.error, 'JIRA_LOGIN_REQUIRED');
});

test('404 with a live session means the issue is missing or unreadable', async () => {
  const result = await fetchIssue(async (url) => {
    if (url.includes('/myself')) return response({ status: 200, json: { accountId: 'a1' } });
    return response({ status: 404 });
  });

  assert.strictEqual(result.error, 'JIRA_ISSUE_NOT_FOUND');
  assert.strictEqual(result.issueKey, 'GS-7076');
});

test('an unanswerable session probe leaves the old generic error', async () => {
  const result = await fetchIssue(async (url) => {
    if (url.includes('/myself')) throw new TypeError('Failed to fetch');
    return response({ status: 404 });
  });

  assert.strictEqual(result.error, 'DESCRIPTION_NOT_FOUND');
});

test('a 500 never triggers the session probe', async () => {
  const seen = [];
  const result = await fetchIssue(async (url) => {
    seen.push(url);
    return response({ status: 500 });
  });

  assert.strictEqual(result.error, 'DESCRIPTION_NOT_FOUND');
  assert.ok(!seen.some((url) => url.includes('/myself')), 'no 404 means no probe');
});

test('one dead version does not mask a real answer from another', async () => {
  let call = 0;
  const result = await fetchIssue(async (url) => {
    if (url.includes('/myself')) return response({ status: 200, json: { accountId: 'a1' } });
    call += 1;
    if (call === 1) throw new TypeError('Failed to fetch');
    return response({ status: 404 });
  });

  assert.notStrictEqual(result.error, 'JIRA_UNREACHABLE');
});

test('401 stays a login error rather than becoming unreachable', async () => {
  const result = await fetchIssue(async () => response({ status: 401 }));

  assert.strictEqual(result.error, 'JIRA_LOGIN_REQUIRED');
  assert.strictEqual(result.issueUrl, `${BASE}/browse/GS-7076`);
});

test('a login HTML page served as 200 is a login error, not unreachable', async () => {
  const result = await fetchIssue(async () =>
    response({ status: 200, contentType: 'text/html' })
  );

  assert.strictEqual(result.error, 'JIRA_LOGIN_REQUIRED');
});
