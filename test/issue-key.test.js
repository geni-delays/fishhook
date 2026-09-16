'use strict';

// Reading the issue key off a Jira tab URL. Cloud moves its issue routes around,
// so every shape we have seen in the wild gets a case here.
const test = require('node:test');
const assert = require('node:assert');

const { parseJiraIssueKeyFromUrl, isSameOrigin, looksLikeIssueKey } = require('../src/issue-key.js');

test('reads the key from a /browse/ URL', () => {
  assert.strictEqual(
    parseJiraIssueKeyFromUrl('https://jira.example.com/browse/GS-123'),
    'GS-123'
  );
});

test('ignores the trailing query and hash on a /browse/ URL', () => {
  assert.strictEqual(
    parseJiraIssueKeyFromUrl('https://acme.atlassian.net/browse/GS-42?focusedId=1#comment-1'),
    'GS-42'
  );
});

test('reads the key from a board URL query parameter', () => {
  assert.strictEqual(
    parseJiraIssueKeyFromUrl(
      'https://acme.atlassian.net/jira/software/projects/GS/boards/1?selectedIssue=GS-7'
    ),
    'GS-7'
  );
  assert.strictEqual(
    parseJiraIssueKeyFromUrl('https://jira.example.com/secure/RapidBoard.jspa?rapidView=3&selectedIssue=GS-8'),
    'GS-8'
  );
});

test('reads the key from a Cloud issue path and a service-desk queue path', () => {
  assert.strictEqual(
    parseJiraIssueKeyFromUrl('https://acme.atlassian.net/jira/software/c/projects/GS/issues/GS-15'),
    'GS-15'
  );
  assert.strictEqual(
    parseJiraIssueKeyFromUrl(
      'https://acme.atlassian.net/jira/servicedesk/projects/SD/queues/custom/1/SD-99'
    ),
    'SD-99'
  );
});

test('prefers the query parameter over a project key sitting in the path', () => {
  assert.strictEqual(
    parseJiraIssueKeyFromUrl(
      'https://acme.atlassian.net/jira/software/projects/GS/boards/1/backlog?selectedIssue=GS-3'
    ),
    'GS-3'
  );
});

test('returns an empty string when the URL carries no issue key', () => {
  assert.strictEqual(parseJiraIssueKeyFromUrl('https://acme.atlassian.net/jira/your-work'), '');
  assert.strictEqual(parseJiraIssueKeyFromUrl('https://fisheye.example.com/cru/CR-11'), 'CR-11');
  assert.strictEqual(parseJiraIssueKeyFromUrl('not a url'), '');
  assert.strictEqual(parseJiraIssueKeyFromUrl(''), '');
});

test('uppercases a lowercase key', () => {
  assert.strictEqual(
    parseJiraIssueKeyFromUrl('https://jira.example.com/browse/gs-123'),
    'GS-123'
  );
});

test('rejects segments that only look like a key', () => {
  assert.strictEqual(looksLikeIssueKey('GS-123'), true);
  assert.strictEqual(looksLikeIssueKey('P-1'), false);
  assert.strictEqual(looksLikeIssueKey('GS-'), false);
  // Three letters or more is an acronym, not a project key here.
  assert.strictEqual(looksLikeIssueKey('UTF-8'), false);
  assert.strictEqual(looksLikeIssueKey('SHA-256'), false);
  assert.strictEqual(looksLikeIssueKey('release-report-all-issues'), false);
});

test('matches the tab against the configured Jira origin only', () => {
  assert.strictEqual(
    isSameOrigin('https://jira.example.com/browse/GS-1', 'https://jira.example.com'),
    true
  );
  // The options page stores an origin, but a hand-typed host has to work too.
  assert.strictEqual(
    isSameOrigin('https://jira.example.com/browse/GS-1', 'jira.example.com'),
    true
  );
  assert.strictEqual(
    isSameOrigin('https://other.atlassian.net/browse/GS-1', 'https://jira.example.com'),
    false
  );
  assert.strictEqual(isSameOrigin('https://jira.example.com/browse/GS-1', ''), false);
  assert.strictEqual(isSameOrigin('', 'https://jira.example.com'), false);
});
