'use strict';

// Covers the Fix versions / Affects versions payload the objectives banner
// renders as tags.
const test = require('node:test');
const assert = require('node:assert');

const { loadBackground } = require('./helpers/load-background.js');

const bg = loadBackground();

function parseVersions(json, issueKey = 'GS-1234') {
  return bg.call('parseIssueVersions(__json, "https://acme.atlassian.net", __key)', {
    __json: json,
    __key: issueKey,
  });
}

test('maps both version fields to named tags with release-report links', () => {
  const result = parseVersions({
    fields: {
      project: { key: 'GS' },
      fixVersions: [{ id: 10796, name: '3.0.10 (RC)', released: false }],
      versions: [{ id: '10500', name: '3.0.9', released: true }],
    },
  });

  assert.deepEqual(result.fixVersions, [
    {
      name: '3.0.10 (RC)',
      url: 'https://acme.atlassian.net/projects/GS/versions/10796/tab/release-report-all-issues',
      released: false,
      archived: false,
    },
  ]);
  assert.deepEqual(result.affectsVersions, [
    {
      name: '3.0.9',
      url: 'https://acme.atlassian.net/projects/GS/versions/10500/tab/release-report-all-issues',
      released: true,
      archived: false,
    },
  ]);
});

test('falls back to the issue key prefix when the project field is absent', () => {
  const result = parseVersions({ fields: { fixVersions: [{ id: '7', name: '1.0' }] } }, 'abc-9');
  assert.strictEqual(
    result.fixVersions[0].url,
    'https://acme.atlassian.net/projects/ABC/versions/7/tab/release-report-all-issues'
  );
});

test('keeps unnamed or missing versions out of the payload', () => {
  const result = parseVersions({
    fields: { fixVersions: [{ id: '1', name: '  ' }, { id: '2' }], versions: null },
  });
  assert.deepEqual(result.fixVersions, []);
  assert.deepEqual(result.affectsVersions, []);
});

test('reads the issue type name from the REST field', () => {
  const result = bg.call('parseIssueType({ fields: { issuetype: __type } })', {
    __type: { name: ' 동작오류 (Problem) ', subtask: false },
  });
  assert.deepEqual(result, { name: '동작오류 (Problem)', subtask: false });
});

test('returns no issue type when the field is missing or unnamed', () => {
  assert.strictEqual(bg.call('parseIssueType({ fields: {} })'), null);
  assert.strictEqual(bg.call('parseIssueType({ fields: { issuetype: { name: " " } } })'), null);
});

test('reads the status name and normalises the status category', () => {
  const result = bg.call('parseIssueStatus({ fields: { status: __status } })', {
    __status: { name: ' 해결됨 ', statusCategory: { key: 'Done' } },
  });
  assert.deepEqual(result, { name: '해결됨', category: 'done' });
});

test('marks an unrecognised or missing status category as unknown', () => {
  const result = bg.call(
    'parseIssueStatus({ fields: { status: { name: "Custom", statusCategory: { key: "undefined" } } } })'
  );
  assert.deepEqual(result, { name: 'Custom', category: 'unknown' });
  assert.strictEqual(bg.call('parseIssueStatus({ fields: {} })'), null);
});

test('emits a plain tag when the version has no id to link to', () => {
  const result = parseVersions({ fields: { versions: [{ name: 'unscheduled' }] } });
  assert.strictEqual(result.affectsVersions[0].url, '');
});

test('links the TS issue key held in the Cloud custom field', () => {
  const result = bg.call('parseTsIssues(__json, "https://acme.atlassian.net")', {
    __json: { fields: { customfield_10353: ' ts-49787 ' } },
  });
  assert.deepEqual(result, [
    { key: 'TS-49787', url: 'https://acme.atlassian.net/browse/TS-49787' },
  ]);
});

test('splits a free-text list of TS keys and drops duplicates and junk', () => {
  const result = bg.call('parseTsIssues(__json, "https://acme.atlassian.net")', {
    __json: { fields: { customfield_10353: 'TS-1, TS-2 TS-1 확인필요 12345' } },
  });
  assert.deepEqual(
    result.map((issue) => issue.key),
    ['TS-1', 'TS-2']
  );
});

test('reads the TS key out of an object or array shaped custom field', () => {
  const fromObject = bg.call('parseTsIssues(__json, "https://acme.atlassian.net")', {
    __json: { fields: { customfield_10353: { value: 'TS-7' } } },
  });
  assert.deepEqual(
    fromObject.map((issue) => issue.key),
    ['TS-7']
  );
  const fromArray = bg.call('parseTsIssues(__json, "https://acme.atlassian.net")', {
    __json: { fields: { customfield_10353: ['TS-7', { value: 'TS-8' }] } },
  });
  assert.deepEqual(
    fromArray.map((issue) => issue.key),
    ['TS-7', 'TS-8']
  );
});

test('links TS keys to the configured TS Jira path when one is set', () => {
  const result = bg.call(
    'parseTsIssues(__json, "https://acme.atlassian.net", "https://tech.example.com/jira")',
    { __json: { fields: { customfield_10353: 'TS-1234' } } }
  );
  assert.deepEqual(result, [
    { key: 'TS-1234', url: 'https://tech.example.com/jira/browse/TS-1234' },
  ]);
});

test('falls back to the main Jira path when the TS Jira path is blank', () => {
  for (const tsBase of ['""', 'null', 'undefined', '"   "']) {
    const result = bg.call(
      `parseTsIssues(__json, "https://acme.atlassian.net", ${tsBase})`,
      { __json: { fields: { customfield_10353: 'TS-1234' } } }
    );
    assert.deepEqual(result, [
      { key: 'TS-1234', url: 'https://acme.atlassian.net/browse/TS-1234' },
    ]);
  }
});

test('keeps the context path of the TS Jira base url', () => {
  const normalized = bg.call(
    'normalizeBaseUrl("tech.example.com/jira/", { keepPath: true })'
  );
  assert.strictEqual(normalized, 'https://tech.example.com/jira');
  assert.strictEqual(
    bg.call('normalizeBaseUrl("https://tech.example.com/jira")'),
    'https://tech.example.com'
  );
});

test('returns no TS issues when the field is absent or empty', () => {
  assert.deepEqual(bg.call('parseTsIssues({ fields: {} }, "https://acme.atlassian.net")'), []);
  assert.deepEqual(
    bg.call('parseTsIssues({ fields: { customfield_10353: "  " } }, "https://acme.atlassian.net")'),
    []
  );
});

// The assignee only travels in the meta-only payload the hovercard asks for.
test('reads the assignee display name from both Cloud and Server shapes', () => {
  assert.deepEqual(
    bg.call('parseIssueAssignee({ fields: { assignee: { displayName: "홍길동" } } })'),
    { name: '홍길동' }
  );
  // Server/DC sends the username too; the display name still wins.
  assert.deepEqual(
    bg.call(
      'parseIssueAssignee({ fields: { assignee: { name: "gildong", displayName: "홍길동" } } })'
    ),
    { name: '홍길동' }
  );
  // Cloud can hide the display name from an anonymised account, leaving only `name`.
  assert.deepEqual(
    bg.call('parseIssueAssignee({ fields: { assignee: { name: "gildong" } } })'),
    { name: 'gildong' }
  );
});

test('an unassigned issue parses to null rather than an empty name', () => {
  assert.strictEqual(bg.call('parseIssueAssignee({ fields: { assignee: null } })'), null);
  assert.strictEqual(bg.call('parseIssueAssignee({ fields: {} })'), null);
  assert.strictEqual(bg.call('parseIssueAssignee({})'), null);
  assert.strictEqual(
    bg.call('parseIssueAssignee({ fields: { assignee: { displayName: "  " } } })'),
    null
  );
});
