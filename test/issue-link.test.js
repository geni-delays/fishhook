'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { loadContentScript } = require('./helpers/load-content-script.js');

const win = loadContentScript('content/issue-link.js');
const {
  isLinkableKey,
  buildIssueUrl,
  splitByIssueKey,
  shouldSkipElement,
  resolveAnchorRewrite,
} = win.FishHookIssueLink;

const JIRA = 'https://jira.example.com';
// The script runs inside a vm context, so its objects carry that context's
// prototype and `deepStrictEqual` would reject them. Copy into plain objects.
const plain = (segments) => Array.from(segments, (segment) => ({ ...segment }));
// The page the anchor sits on, for resolving relative hrefs.
const resolveHref = (href) => new URL(String(href || ''), 'https://fisheye.example.com/cru/RGS-1').href;

test('links Jira issue keys but not Crucible review keys', () => {
  assert.strictEqual(isLinkableKey('GS-12345'), true);
  assert.strictEqual(isLinkableKey('gs-12345'), true);
  assert.strictEqual(isLinkableKey('TS-7'), true);
  // Review keys live on the Fisheye host and are not Jira issues.
  assert.strictEqual(isLinkableKey('RGS-1234'), false);
  assert.strictEqual(isLinkableKey('CR-9'), false);
  assert.strictEqual(isLinkableKey('GS12345'), false);
  assert.strictEqual(isLinkableKey(''), false);
});

test('builds a browse URL on the configured Jira, trailing slash or not', () => {
  assert.strictEqual(buildIssueUrl(JIRA, 'GS-1'), `${JIRA}/browse/GS-1`);
  assert.strictEqual(buildIssueUrl(`${JIRA}/`, 'gs-1'), `${JIRA}/browse/GS-1`);
  assert.strictEqual(buildIssueUrl('', 'GS-1'), '');
  assert.strictEqual(buildIssueUrl(JIRA, 'RGS-1'), '');
});

test('splits text into plain and issue-key segments', () => {
  assert.deepStrictEqual(plain(splitByIssueKey('fix GS-123 now')), [
    { text: 'fix ' },
    { text: 'GS-123', key: 'GS-123' },
    { text: ' now' },
  ]);
});

test('keeps review keys as plain text while linking the Jira key beside them', () => {
  assert.deepStrictEqual(plain(splitByIssueKey('RGS-10: GS-99 review')), [
    { text: 'RGS-10: ' },
    { text: 'GS-99', key: 'GS-99' },
    { text: ' review' },
  ]);
});

test('returns nothing for text without a linkable key, so the node is left alone', () => {
  assert.deepStrictEqual(plain(splitByIssueKey('no keys here')), []);
  assert.deepStrictEqual(plain(splitByIssueKey('RGS-10 only')), []);
  assert.deepStrictEqual(plain(splitByIssueKey('')), []);
});

test('handles several keys in one run of text', () => {
  const segments = splitByIssueKey('GS-1 and GS-2');
  assert.strictEqual(
    segments
      .filter((segment) => segment.key)
      .map((segment) => segment.key)
      .join(','),
    'GS-1,GS-2'
  );
  assert.strictEqual(segments.map((s) => s.text).join(''), 'GS-1 and GS-2');
});

test('skips code, form and already-linked subtrees', () => {
  assert.strictEqual(shouldSkipElement({ tagName: 'PRE' }), true);
  assert.strictEqual(shouldSkipElement({ tagName: 'A' }), true);
  assert.strictEqual(shouldSkipElement({ tagName: 'TEXTAREA' }), true);
  assert.strictEqual(shouldSkipElement({ tagName: 'DIV', className: 'diff-container' }), true);
  assert.strictEqual(shouldSkipElement({ tagName: 'DIV', className: 'code panel' }), true);
  // Our own injected body already links the keys it renders.
  assert.strictEqual(shouldSkipElement({ tagName: 'SPAN', className: 'fishhook-issue-link' }), true);
  assert.strictEqual(shouldSkipElement({ tagName: 'DIV', id: 'diffs' }), true);
  assert.strictEqual(shouldSkipElement({ tagName: 'DIV', isContentEditable: true }), true);
  assert.strictEqual(shouldSkipElement({ tagName: 'TD', className: 'title-content' }), false);
});

function anchor(href, text) {
  return { getAttribute: () => href, textContent: text };
}

test('rewrites the dead Fisheye issue link to the configured Jira', () => {
  const rewrite = resolveAnchorRewrite(anchor('/browse/GS-500', 'GS-500'), JIRA, resolveHref);
  assert.strictEqual(rewrite.key, 'GS-500');
  assert.strictEqual(rewrite.issueUrl, `${JIRA}/browse/GS-500`);
});

test('reads the key from the href when the anchor text is the issue summary', () => {
  const rewrite = resolveAnchorRewrite(
    anchor('https://old-jira.example.com/browse/GS-7', 'Some summary'),
    JIRA,
    resolveHref
  );
  assert.strictEqual(rewrite.key, 'GS-7');
});

test('leaves an anchor that already points at the configured Jira alone', () => {
  assert.strictEqual(
    resolveAnchorRewrite(anchor(`${JIRA}/browse/GS-8`, 'GS-8'), JIRA, resolveHref),
    null
  );
});

test('leaves anchors that carry no Jira issue key alone', () => {
  assert.strictEqual(resolveAnchorRewrite(anchor('/cru/RGS-1', 'RGS-1'), JIRA, resolveHref), null);
  assert.strictEqual(resolveAnchorRewrite(anchor('/admin', 'Admin'), JIRA, resolveHref), null);
});
