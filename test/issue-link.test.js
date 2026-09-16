'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { loadContentScript } = require('./helpers/load-content-script.js');

const win = loadContentScript('content/issue-link.js');
const {
  isLinkableKey,
  pickIssueKeyAtStart,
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
  // No upper bound on the issue number.
  assert.strictEqual(isLinkableKey('GS-1234567890'), true);
  // Review keys live on the Fisheye host and are not Jira issues.
  assert.strictEqual(isLinkableKey('CR-9'), false);
  assert.strictEqual(isLinkableKey('GS12345'), false);
  assert.strictEqual(isLinkableKey(''), false);
});

test('requires exactly two letters before the dash and digits after it', () => {
  // Three or more letters is what let UTF-8 and friends through before.
  assert.strictEqual(isLinkableKey('UTF-8'), false);
  assert.strictEqual(isLinkableKey('SHA-256'), false);
  assert.strictEqual(isLinkableKey('ISO-8601'), false);
  assert.strictEqual(isLinkableKey('CVE-2024'), false);
  assert.strictEqual(isLinkableKey('RGS-1234'), false);
  assert.strictEqual(isLinkableKey('G-1'), false);
  assert.strictEqual(isLinkableKey('G1-1'), false);
  assert.strictEqual(isLinkableKey('GS-'), false);
  assert.strictEqual(isLinkableKey('GS-12a'), false);
});

test('leaves acronym-shaped words in prose alone', () => {
  assert.deepStrictEqual(plain(splitByIssueKey('UTF-8 인코딩 문제')), []);
  assert.deepStrictEqual(plain(splitByIssueKey('SHA-256 해시')), []);
  assert.deepStrictEqual(plain(splitByIssueKey('CVE-2024-1234 대응')), []);
  // The key still wins when it sits next to one.
  assert.strictEqual(
    plain(splitByIssueKey('UTF-8 관련 GS-42'))
      .filter((segment) => segment.key)
      .map((segment) => segment.key)
      .join(','),
    'GS-42'
  );
});

test('builds a browse URL on the configured Jira, trailing slash or not', () => {
  assert.strictEqual(buildIssueUrl(JIRA, 'GS-1'), `${JIRA}/browse/GS-1`);
  assert.strictEqual(buildIssueUrl(`${JIRA}/`, 'gs-1'), `${JIRA}/browse/GS-1`);
  assert.strictEqual(buildIssueUrl('', 'GS-1'), '');
  assert.strictEqual(buildIssueUrl(JIRA, 'CR-1'), '');
  assert.strictEqual(buildIssueUrl(JIRA, 'UTF-8'), '');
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

test('takes the issue key from the front of a review title', () => {
  assert.strictEqual(pickIssueKeyAtStart('GS-99 로그인 오류 수정'), 'GS-99');
  assert.strictEqual(pickIssueKeyAtStart('  gs-99: 수정  '), 'GS-99');
  // Fisheye labels the title with its own review key first.
  assert.strictEqual(pickIssueKeyAtStart('RGS-10: GS-99 수정'), 'GS-99');
  assert.strictEqual(pickIssueKeyAtStart('RGS-10 GS-99 수정'), 'GS-99');
});

test('ignores a key that is only mentioned later in the title', () => {
  // The review is about GS-99; GS-12 is a reference.
  assert.strictEqual(pickIssueKeyAtStart('GS-99 수정 (GS-12 후속)'), 'GS-99');
  assert.strictEqual(pickIssueKeyAtStart('로그인 오류 GS-99 수정'), null);
  assert.strictEqual(pickIssueKeyAtStart('UTF-8 인코딩 GS-99'), null);
  assert.strictEqual(pickIssueKeyAtStart('RGS-10 리뷰'), null);
  assert.strictEqual(pickIssueKeyAtStart(''), null);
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
  assert.strictEqual(resolveAnchorRewrite(anchor('/docs/UTF-8', 'UTF-8'), JIRA, resolveHref), null);
  assert.strictEqual(resolveAnchorRewrite(anchor('/admin', 'Admin'), JIRA, resolveHref), null);
});
