'use strict';

// ADF -> Markdown for the clipboard. The point of the renderer is that structure
// survives into an AI prompt, so the cases here are the structures the HTML
// pipeline paints with CSS: tables, code fences, nesting.
const test = require('node:test');
const assert = require('node:assert');

const { renderAdfToMarkdown, buildIssueMarkdown } = require('../src/adf-markdown.js');

function doc(...content) {
  return { type: 'doc', content };
}

function paragraph(...content) {
  return { type: 'paragraph', content };
}

function plain(text, marks) {
  return marks ? { type: 'text', text, marks } : { type: 'text', text };
}

function cell(type, text, attrs = {}) {
  return { type, attrs, content: [paragraph(plain(text))] };
}

test('renders headings and paragraphs with a blank line between blocks', () => {
  const markdown = renderAdfToMarkdown(
    doc(
      { type: 'heading', attrs: { level: 2 }, content: [plain('재현 절차')] },
      paragraph(plain('로그인 후 재시도가 실행되지 않는다.'))
    )
  );

  assert.strictEqual(markdown, '## 재현 절차\n\n로그인 후 재시도가 실행되지 않는다.');
});

test('clamps the heading level to 6', () => {
  const markdown = renderAdfToMarkdown(
    doc({ type: 'heading', attrs: { level: 9 }, content: [plain('깊은 제목')] })
  );

  assert.strictEqual(markdown, '###### 깊은 제목');
});

test('maps inline marks and drops the ones Markdown has no spelling for', () => {
  const markdown = renderAdfToMarkdown(
    doc(
      paragraph(
        plain('굵게', [{ type: 'strong' }]),
        plain(' '),
        plain('기울임', [{ type: 'em' }]),
        plain(' '),
        plain('retry(3)', [{ type: 'code' }]),
        plain(' '),
        plain('취소선', [{ type: 'strike' }]),
        plain(' '),
        plain('밑줄', [{ type: 'underline' }, { type: 'textColor', attrs: { color: '#ff0000' } }])
      )
    )
  );

  assert.strictEqual(markdown, '**굵게** *기울임* `retry(3)` ~~취소선~~ 밑줄');
});

test('renders links, and keeps the text when the href is unsafe', () => {
  const markdown = renderAdfToMarkdown(
    doc(
      paragraph(plain('문서', [{ type: 'link', attrs: { href: 'https://example.com/a' } }])),
      paragraph(plain('위험', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]))
    )
  );

  assert.strictEqual(markdown, '[문서](https://example.com/a)\n\n위험');
});

test('nests bullet and ordered lists with matching indentation', () => {
  const markdown = renderAdfToMarkdown(
    doc({
      type: 'orderedList',
      content: [
        {
          type: 'listItem',
          content: [
            paragraph(plain('로그인 시도')),
            {
              type: 'bulletList',
              content: [{ type: 'listItem', content: [paragraph(plain('세션 만료 상태'))] }],
            },
          ],
        },
        { type: 'listItem', content: [paragraph(plain('재시도 확인'))] },
      ],
    })
  );

  assert.strictEqual(
    markdown,
    '1. 로그인 시도\n\n   - 세션 만료 상태\n2. 재시도 확인'
  );
});

test('starts an ordered list at the ADF order attribute', () => {
  const markdown = renderAdfToMarkdown(
    doc({
      type: 'orderedList',
      attrs: { order: 3 },
      content: [
        { type: 'listItem', content: [paragraph(plain('셋'))] },
        { type: 'listItem', content: [paragraph(plain('넷'))] },
      ],
    })
  );

  assert.strictEqual(markdown, '3. 셋\n4. 넷');
});

test('renders task items as checkboxes', () => {
  const markdown = renderAdfToMarkdown(
    doc({
      type: 'taskList',
      content: [
        { type: 'taskItem', attrs: { state: 'DONE' }, content: [plain('재현')] },
        { type: 'taskItem', attrs: { state: 'TODO' }, content: [plain('수정')] },
      ],
    })
  );

  assert.strictEqual(markdown, '- [x] 재현\n- [ ] 수정');
});

test('fences code blocks with the language', () => {
  const markdown = renderAdfToMarkdown(
    doc({
      type: 'codeBlock',
      attrs: { language: 'java' },
      content: [{ type: 'text', text: 'retry(3);\nreturn null;' }],
    })
  );

  assert.strictEqual(markdown, '```java\nretry(3);\nreturn null;\n```');
});

test('widens the fence when the code body already contains a fence', () => {
  const markdown = renderAdfToMarkdown(
    doc({
      type: 'codeBlock',
      attrs: {},
      content: [{ type: 'text', text: '```\nnested\n```' }],
    })
  );

  assert.strictEqual(markdown, '````\n```\nnested\n```\n````');
});

test('drops an unsafe code block language instead of emitting it', () => {
  const markdown = renderAdfToMarkdown(
    doc({
      type: 'codeBlock',
      attrs: { language: 'java script"onerror' },
      content: [{ type: 'text', text: 'x' }],
    })
  );

  assert.strictEqual(markdown, '```javascriptonerror\nx\n```');
});

test('renders a GFM table with a separator row', () => {
  const markdown = renderAdfToMarkdown(
    doc({
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [cell('tableHeader', '케이스'), cell('tableHeader', '기대')],
        },
        {
          type: 'tableRow',
          content: [cell('tableCell', '401'), cell('tableCell', '재시도')],
        },
      ],
    })
  );

  assert.strictEqual(
    markdown,
    '| 케이스 | 기대 |\n| --- | --- |\n| 401 | 재시도 |'
  );
});

test('expands merged cells across every grid position they cover', () => {
  const markdown = renderAdfToMarkdown(
    doc({
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            cell('tableHeader', '구분'),
            cell('tableHeader', '변경 전'),
            cell('tableHeader', '변경 후'),
          ],
        },
        {
          type: 'tableRow',
          content: [
            cell('tableCell', '위협 관리', { rowspan: 2 }),
            cell('tableCell', '없음', { colspan: 2 }),
          ],
        },
        {
          type: 'tableRow',
          content: [cell('tableCell', '차단'), cell('tableCell', '허용')],
        },
      ],
    })
  );

  assert.strictEqual(
    markdown,
    [
      '| 구분 | 변경 전 | 변경 후 |',
      '| --- | --- | --- |',
      '| 위협 관리 | 없음 | 없음 |',
      '| 위협 관리 | 차단 | 허용 |',
    ].join('\n')
  );
});

test('escapes a pipe inside a table cell and keeps line breaks as <br>', () => {
  const markdown = renderAdfToMarkdown(
    doc({
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            cell('tableHeader', 'a | b'),
            {
              type: 'tableCell',
              attrs: {},
              content: [paragraph(plain('첫 줄')), paragraph(plain('둘째 줄'))],
            },
          ],
        },
      ],
    })
  );

  assert.strictEqual(markdown, '| a \\| b | 첫 줄<br>둘째 줄 |\n| --- | --- |');
});

test('renders media as a placeholder using the resolved attachment name', () => {
  const adf = doc({
    type: 'mediaSingle',
    attrs: { layout: 'center' },
    content: [
      { type: 'media', attrs: { id: 'media-1', type: 'file', collection: 'attachment' } },
      { type: 'media', attrs: { id: 'media-2', type: 'file', collection: 'attachment' } },
    ],
  });

  const attachments = {
    'media-1': { filename: 'capture.png', mimeType: 'image/png' },
    'media-2': { filename: 'demo.mp4', mimeType: 'video/mp4' },
  };

  const markdown = renderAdfToMarkdown(adf, {
    resolveMedia: (node) => attachments[node.attrs.id] || null,
  });

  assert.strictEqual(markdown, '![capture.png](capture.png)[video: demo.mp4]');
});

test('falls back to the media alt and the file extension when nothing resolves', () => {
  const markdown = renderAdfToMarkdown(
    doc(
      paragraph({ type: 'media', attrs: { id: 'x', alt: 'screen.png' } }),
      paragraph({ type: 'media', attrs: { id: 'y', alt: 'spec.pdf' } }),
      paragraph({ type: 'media', attrs: { id: 'z' } })
    )
  );

  assert.strictEqual(
    markdown,
    '![screen.png](screen.png)\n\n[media: spec.pdf]\n\n[media]'
  );
});

test('renders blockquote, panel and rule', () => {
  const markdown = renderAdfToMarkdown(
    doc(
      { type: 'blockquote', content: [paragraph(plain('인용문'))] },
      { type: 'rule' },
      {
        type: 'panel',
        attrs: { panelType: 'warning' },
        content: [paragraph(plain('주의 사항'))],
      }
    )
  );

  assert.strictEqual(markdown, '> 인용문\n\n---\n\n> **WARNING**\n>\n> 주의 사항');
});

test('renders cards, mentions, status and expand titles', () => {
  const markdown = renderAdfToMarkdown(
    doc(
      { type: 'blockCard', attrs: { url: 'https://example.com/a' } },
      paragraph(
        { type: 'mention', attrs: { text: '@홍길동' } },
        plain(' '),
        { type: 'status', attrs: { text: 'In Progress' } }
      ),
      {
        type: 'expand',
        attrs: { title: '로그' },
        content: [paragraph(plain('스택 트레이스'))],
      }
    )
  );

  assert.strictEqual(
    markdown,
    '<https://example.com/a>\n\n@홍길동 [In Progress]\n\n**로그**\n\n스택 트레이스'
  );
});

test('keeps the content of an unknown node instead of dropping it', () => {
  const markdown = renderAdfToMarkdown(
    doc({ type: 'someFutureNode', content: [paragraph(plain('살아남는 본문'))] })
  );

  assert.strictEqual(markdown, '살아남는 본문');
});

test('returns an empty string for a missing or non-object doc', () => {
  assert.strictEqual(renderAdfToMarkdown(null), '');
  assert.strictEqual(renderAdfToMarkdown('설명'), '');
});

const LABELS = {
  issueType: '타입',
  status: '상태',
  fixVersions: 'Fix versions',
  affectsVersions: 'Affects versions',
  tsIssue: 'TS issue',
  noDescription: '(본문 없음)',
};

test('builds the issue header with key, url and meta line', () => {
  const markdown = buildIssueMarkdown(
    {
      issueKey: 'PROJ-123',
      issueTitle: '로그인 실패 시 재시도 누락',
      issueUrl: 'https://jira.example.com/browse/PROJ-123',
      issueType: { name: 'Bug' },
      status: { name: 'In Progress', category: 'indeterminate' },
      fixVersions: [{ name: '3.2.0' }, { name: '3.2.1' }],
      affectsVersions: [{ name: '3.1.0' }],
      markdown: '## 재현 절차\n\n1. 로그인',
    },
    LABELS
  );

  assert.strictEqual(
    markdown,
    [
      '# [PROJ-123] 로그인 실패 시 재시도 누락',
      'https://jira.example.com/browse/PROJ-123',
      '타입: Bug · 상태: In Progress · Fix versions: 3.2.0, 3.2.1 · Affects versions: 3.1.0',
      '',
      '---',
      '',
      '## 재현 절차',
      '',
      '1. 로그인',
      '',
    ].join('\n')
  );
});

test('omits meta entries that have no value and never lists attachments', () => {
  const markdown = buildIssueMarkdown(
    {
      issueKey: 'PROJ-9',
      issueTitle: '제목',
      issueUrl: 'https://jira.example.com/browse/PROJ-9',
      issueType: { name: 'Task' },
      status: { name: '' },
      fixVersions: [],
      affectsVersions: [],
      attachments: [{ filename: 'capture.png', url: 'https://jira.example.com/x' }],
      markdown: '본문',
    },
    LABELS
  );

  assert.strictEqual(
    markdown,
    '# [PROJ-9] 제목\nhttps://jira.example.com/browse/PROJ-9\n타입: Task\n\n---\n\n본문\n'
  );
  assert.ok(!markdown.includes('capture.png'));
});

test('uses the no-description label when the body is empty', () => {
  const markdown = buildIssueMarkdown(
    { issueKey: 'PROJ-1', issueTitle: '제목', markdown: '   ' },
    LABELS
  );

  assert.strictEqual(markdown, '# [PROJ-1] 제목\n\n---\n\n(본문 없음)\n');
});

test('adds the linked TS issue keys to the copied meta line', () => {
  const markdown = buildIssueMarkdown(
    {
      issueKey: 'PROJ-1',
      issueTitle: '제목',
      issueType: { name: 'Bug' },
      tsIssues: [{ key: 'TS-49787' }, { key: 'TS-49788' }],
      markdown: '본문',
    },
    LABELS
  );

  assert.match(markdown, /타입: Bug · TS issue: TS-49787, TS-49788/);
});
