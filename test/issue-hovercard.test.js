'use strict';

// The issue key hovercard: what it renders for each state, where it lands next
// to the key, and how a background response maps onto that. The DOM plumbing
// (listeners, hover intent timers) has no automated test — see the manual
// checklist in docs/issue-hovercard.md.
const test = require('node:test');
const assert = require('node:assert');

const { loadContentScript } = require('./helpers/load-content-script.js');

const metaWin = loadContentScript('content/issue-meta.js');
const linkWin = loadContentScript('content/issue-link.js');
// The card borrows the status lozenge from the meta row and the key shape rule
// from the linker, so both are registered the way manifest.json orders them.
const win = loadContentScript('content/issue-hovercard.js', {
  FishHookIssueMeta: metaWin.FishHookIssueMeta,
  FishHookIssueLink: linkWin.FishHookIssueLink,
  chrome: { runtime: {} },
});
const { buildCardHtml, resolvePlacement, describeResult, errorLabelKey, issueKeyOf } =
  win.FishHookIssueHovercard;

const LABELS = {
  hovercardLoading: '불러오는 중…',
  hovercardAssignee: '담당자',
  hovercardUnassigned: '담당자 없음',
  hovercardLoginRequired: 'Jira에 로그인하면 내용이 보입니다.',
  hovercardNotFound: '이슈가 없거나 볼 권한이 없습니다.',
  hovercardUnreachable: 'Jira에 연결하지 못했습니다.',
  hovercardJiraUrlRequired: '환경설정에 Jira 경로가 없습니다.',
  hovercardFailed: '이슈 정보를 불러오지 못했습니다.',
};

const READY = {
  state: 'ready',
  issueKey: 'GS-12345',
  issueTitle: '로그인 실패 로그가 남지 않는 문제',
  status: { name: '진행 중', category: 'indeterminate' },
  assignee: { name: '홍길동' },
};

test('renders the key, status, summary and assignee — and nothing else', () => {
  const html = buildCardHtml(READY, LABELS);

  assert.ok(html.includes('>GS-12345<'));
  assert.ok(html.includes('로그인 실패 로그가 남지 않는 문제'));
  assert.ok(html.includes('홍길동'));
  // The lozenge colour comes from statusCategory, shared with the meta row.
  assert.ok(html.includes('fishhook-issue-meta__status--indeterminate'));
  assert.ok(html.includes('진행 중'));
  // Fields the card deliberately leaves out have no markup to hang them on.
  assert.ok(!html.includes('fixVersions'));
  assert.ok(!html.includes('fishhook-issue-meta__versions'));
});

test('an unassigned issue says so instead of dropping the row', () => {
  const html = buildCardHtml({ ...READY, assignee: null }, LABELS);

  assert.ok(html.includes('담당자 없음'));
  assert.ok(html.includes('fishhook-issue-hovercard__value--empty'));
});

test('a missing summary leaves the title line out but keeps the rest', () => {
  const html = buildCardHtml({ ...READY, issueTitle: '   ' }, LABELS);

  assert.ok(!html.includes('fishhook-issue-hovercard__title'));
  assert.ok(html.includes('홍길동'));
  assert.ok(html.includes('>GS-12345<'));
});

test('escapes the summary and the assignee name', () => {
  const html = buildCardHtml(
    {
      ...READY,
      issueTitle: '<img src=x onerror="alert(1)">',
      assignee: { name: '"><script>alert(1)</script>' },
    },
    LABELS
  );

  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<script'));
  assert.ok(html.includes('&lt;img'));
});

test('the loading state shows a hint and no status lozenge', () => {
  const html = buildCardHtml({ state: 'loading', issueKey: 'GS-1' }, LABELS);

  assert.ok(html.includes('불러오는 중…'));
  assert.ok(!html.includes('fishhook-issue-meta__status'));
  assert.ok(html.includes('>GS-1<'));
});

test('an error state says what went wrong rather than rendering an empty card', () => {
  const html = buildCardHtml(
    { state: 'error', issueKey: 'GS-1', messageKey: 'hovercardLoginRequired' },
    LABELS
  );

  assert.ok(html.includes('Jira에 로그인하면 내용이 보입니다.'));
  assert.ok(html.includes('fishhook-issue-hovercard__hint--error'));
});

test('unknown label keys fall back to the generic failure text', () => {
  const html = buildCardHtml({ state: 'error', issueKey: 'GS-1', messageKey: 'nope' }, LABELS);
  assert.ok(html.includes('이슈 정보를 불러오지 못했습니다.'));
});

test('maps each fetch failure code to its own message', () => {
  assert.strictEqual(errorLabelKey('JIRA_LOGIN_REQUIRED'), 'hovercardLoginRequired');
  assert.strictEqual(errorLabelKey('JIRA_PERMISSION_REQUIRED'), 'hovercardLoginRequired');
  assert.strictEqual(errorLabelKey('JIRA_ISSUE_NOT_FOUND'), 'hovercardNotFound');
  assert.strictEqual(errorLabelKey('INVALID_ISSUE_KEY'), 'hovercardNotFound');
  assert.strictEqual(errorLabelKey('JIRA_UNREACHABLE'), 'hovercardUnreachable');
  assert.strictEqual(errorLabelKey('JIRA_URL_NOT_CONFIGURED'), 'hovercardJiraUrlRequired');
  assert.strictEqual(errorLabelKey('NO_RESPONSE'), 'hovercardFailed');
  assert.strictEqual(errorLabelKey(''), 'hovercardFailed');
});

test('turns a background response into a card view', () => {
  const ready = describeResult(
    {
      ok: true,
      issueTitle: '제목',
      status: { name: '해결됨', category: 'done' },
      assignee: { name: '김철수' },
    },
    'GS-7'
  );
  assert.strictEqual(ready.state, 'ready');
  assert.strictEqual(ready.issueKey, 'GS-7');
  assert.strictEqual(ready.assignee.name, '김철수');

  const failed = describeResult({ ok: false, error: 'JIRA_UNREACHABLE' }, 'GS-7');
  assert.deepStrictEqual(
    { ...failed },
    { state: 'error', issueKey: 'GS-7', messageKey: 'hovercardUnreachable' }
  );

  // A dropped sendMessage callback lands here as no response at all.
  assert.strictEqual(describeResult(null, 'GS-7').messageKey, 'hovercardFailed');
});

const VIEWPORT = { width: 1200, height: 800 };
const SIZE = { width: 320, height: 120 };
const rect = (left, top, width = 80, height = 18) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

test('sits below the key and lines up with its left edge', () => {
  const position = resolvePlacement(rect(200, 300), SIZE, VIEWPORT);

  assert.strictEqual(position.placement, 'below');
  assert.strictEqual(position.left, 200);
  assert.strictEqual(position.top, 318 + 8);
});

test('flips above when there is no room below but there is above', () => {
  const position = resolvePlacement(rect(200, 700), SIZE, VIEWPORT);

  assert.strictEqual(position.placement, 'above');
  assert.strictEqual(position.top, 700 - 8 - 120);
});

test('stays below when neither side fits, so the card never jumps off screen', () => {
  const position = resolvePlacement(rect(200, 60), SIZE, { width: 1200, height: 200 });

  assert.strictEqual(position.placement, 'below');
  assert.ok(position.top + SIZE.height <= 200);
  assert.ok(position.top >= 8);
});

test('pulls the card back inside the right edge', () => {
  // A key at the far right of a wide dashboard table.
  const position = resolvePlacement(rect(1150, 300), SIZE, VIEWPORT);

  assert.strictEqual(position.left, 1200 - 8 - 320);
  assert.ok(position.left + SIZE.width + 8 <= VIEWPORT.width);
});

test('never places the card left of the viewport margin', () => {
  assert.strictEqual(resolvePlacement(rect(-40, 300), SIZE, VIEWPORT).left, 8);
  // A viewport narrower than the card still gets the margin, not a negative left.
  assert.strictEqual(resolvePlacement(rect(10, 300), SIZE, { width: 200, height: 800 }).left, 8);
});

test('reads the key off the link attribute, not its text', () => {
  // A rewritten anchor keeps the review row's own text, which is the title.
  const rewritten = {
    getAttribute: (name) => (name === 'data-fishhook-issue-key' ? 'GS-42' : null),
    textContent: 'GS-42 로그인 오류 수정 (GS-12 후속)',
  };
  assert.strictEqual(issueKeyOf(rewritten), 'GS-42');

  const bare = { getAttribute: () => null, textContent: 'gs-42' };
  assert.strictEqual(issueKeyOf(bare), 'GS-42');

  const prose = { getAttribute: () => null, textContent: '로그인 오류 수정' };
  assert.strictEqual(issueKeyOf(prose), '');
  assert.strictEqual(issueKeyOf(null), '');
});

// The meta-only fetch behind the card. It is a separate shape of the same
// FISHHOOK_FETCH_JIRA_CONTENT message, so the request it sends is worth pinning:
// a list page can fire one per key the pointer crosses.
const { loadBackground } = require('./helpers/load-background.js');

const BASE = 'https://jira.example.com';

function metaResponse(json) {
  return {
    status: 200,
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => json,
  };
}

async function fetchIssue(options, json) {
  const urls = [];
  const bg = loadBackground();
  bg.call(
    'chrome.storage.sync = { get: async (key) => (key === "fishhook.jiraBaseUrl" ? { [key]: __base } : {}) }; fetch = __fetch;',
    {
      __base: BASE,
      __fetch: async (url) => {
        urls.push(url);
        return metaResponse(json);
      },
    }
  );
  const result = await bg.call('fetchJiraIssue("GS-7076", __options)', { __options: options });
  return { result, urls };
}

test('metaOnly asks Jira for three fields and skips the rendered description', async () => {
  const { urls } = await fetchIssue({ metaOnly: true }, { fields: { summary: '제목' } });

  assert.strictEqual(urls.length, 1, 'the first API version should answer');
  assert.ok(urls[0].includes('fields=summary,status,assignee'));
  assert.ok(!urls[0].includes('expand=renderedFields'));
  assert.ok(!urls[0].includes('attachment'));
});

test('a full fetch still asks for the description and its rendered form', async () => {
  const { urls } = await fetchIssue(
    {},
    { fields: { summary: '제목', description: '본문' } }
  );

  assert.ok(urls[0].includes('expand=renderedFields'));
  assert.ok(urls[0].includes('description'));
});

test('metaOnly returns the card fields, description or not', async () => {
  const { result } = await fetchIssue(
    { metaOnly: true },
    {
      fields: {
        summary: '로그인 오류',
        status: { name: '진행 중', statusCategory: { key: 'indeterminate' } },
        assignee: { displayName: '홍길동' },
      },
    }
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.issueTitle, '로그인 오류');
  assert.strictEqual(result.issueUrl, `${BASE}/browse/GS-7076`);
  assert.deepStrictEqual({ ...result.status }, { name: '진행 중', category: 'indeterminate' });
  assert.deepStrictEqual({ ...result.assignee }, { name: '홍길동' });
  // An empty description is not an error here — the card never asked for one.
  assert.strictEqual(result.error, undefined);
});

test('metaOnly on an unassigned issue with no status still succeeds', async () => {
  const { result } = await fetchIssue(
    { metaOnly: true },
    { fields: { summary: '제목', assignee: null, status: null } }
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.assignee, null);
  assert.strictEqual(result.status, null);
});

// Fisheye hangs a `title` on the containers around an issue key — the review
// title element, the list row — and a native tooltip is inherited from the
// nearest ancestor that has one. So taking our own title off while the card is
// open does not remove a tooltip; it hands it to Fisheye.
const { suppressNativeTooltip, restoreNativeTooltip } = win.FishHookIssueHovercard;

function fakeLink(attributes = {}) {
  const attrs = { ...attributes };
  return {
    attrs,
    getAttribute: (name) => (name in attrs ? attrs[name] : null),
    setAttribute: (name, value) => {
      attrs[name] = value;
    },
    removeAttribute: (name) => {
      delete attrs[name];
    },
  };
}

test('blanks the link title rather than removing it, so no ancestor title shows', () => {
  const link = fakeLink({ title: 'Jira로 이동 (GS-42)' });

  suppressNativeTooltip(link);
  assert.strictEqual(link.attrs.title, '', 'an empty title stops the ancestor lookup');
  assert.ok('title' in link.attrs, 'removing it would let the container tooltip through');

  restoreNativeTooltip();
  assert.strictEqual(link.attrs.title, 'Jira로 이동 (GS-42)');
});

test('a link that had no title of its own gets the attribute back off again', () => {
  const link = fakeLink();

  suppressNativeTooltip(link);
  assert.strictEqual(link.attrs.title, '');

  restoreNativeTooltip();
  assert.ok(!('title' in link.attrs));
});

test('opening a card on another key restores the first link first', () => {
  const first = fakeLink({ title: 'Jira로 이동 (GS-1)' });
  const second = fakeLink({ title: 'Jira로 이동 (GS-2)' });

  suppressNativeTooltip(first);
  suppressNativeTooltip(second);

  assert.strictEqual(first.attrs.title, 'Jira로 이동 (GS-1)', 'the first link is handed back');
  assert.strictEqual(second.attrs.title, '');

  restoreNativeTooltip();
  assert.strictEqual(second.attrs.title, 'Jira로 이동 (GS-2)');
});

// A working link into the configured Jira — a URL pasted into a comment, say —
// is left alone by the linker, so the card reads the key off its href.
const { issueKeyFromJiraHref } = linkWin.FishHookIssueLink;

test('reads the key from a /browse/ link into the configured Jira', () => {
  const base = 'https://jira.example.com';
  assert.strictEqual(issueKeyFromJiraHref(`${base}/browse/GS-10`, base), 'GS-10');
  assert.strictEqual(issueKeyFromJiraHref(`${base}/browse/gs-10/`, `${base}/`), 'GS-10');
  // A comment permalink is still that issue.
  assert.strictEqual(
    issueKeyFromJiraHref(`${base}/browse/GS-10?focusedCommentId=1#comment-1`, base),
    'GS-10'
  );
});

test('a Jira base with a path must match as a prefix', () => {
  const base = 'https://tech.example.com/jira';
  assert.strictEqual(issueKeyFromJiraHref(`${base}/browse/GS-10`, base), 'GS-10');
  assert.strictEqual(issueKeyFromJiraHref('https://tech.example.com/browse/GS-10', base), '');
  assert.strictEqual(
    issueKeyFromJiraHref('https://tech.example.com/jira2/browse/GS-10', base),
    ''
  );
});

test('ignores links to other hosts, other pages and non-issue keys', () => {
  const base = 'https://jira.example.com';
  // The card would ask the configured Jira, which may hold a different GS-10.
  assert.strictEqual(issueKeyFromJiraHref('https://other.example.com/browse/GS-10', base), '');
  assert.strictEqual(issueKeyFromJiraHref('http://jira.example.com/browse/GS-10', base), '');
  assert.strictEqual(issueKeyFromJiraHref(`${base}/browse/GS-10/attachments`, base), '');
  assert.strictEqual(issueKeyFromJiraHref(`${base}/projects/GS/issues/GS-10`, base), '');
  assert.strictEqual(issueKeyFromJiraHref(`${base}/browse/UTF-8`, base), '');
  assert.strictEqual(issueKeyFromJiraHref(`${base}/browse/CR-9`, base), '');
  assert.strictEqual(issueKeyFromJiraHref(`${base}/browse/%E0%A4%A`, base), '');
  assert.strictEqual(issueKeyFromJiraHref('not a url', base), '');
  assert.strictEqual(issueKeyFromJiraHref(`${base}/browse/GS-10`, ''), '');
});

test('a plain Jira link gives its key from the href, even when the text is the URL', () => {
  const link = {
    getAttribute: () => null,
    href: 'https://jira.example.com/browse/GS-10',
    textContent: 'https://jira.example.com/browse/GS-10',
  };
  assert.strictEqual(issueKeyOf(link, 'https://jira.example.com'), 'GS-10');
  // Without a configured Jira there is nothing to match the host against.
  assert.strictEqual(issueKeyOf(link, ''), '');
});
