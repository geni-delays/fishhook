'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { loadContentScript } = require('./helpers/load-content-script.js');

const win = loadContentScript('content/description-renderer.js');
const { wrapCodeLines } = win.FishHookDescriptionRenderer;

test('wraps every logical line so the CSS counter can number it', () => {
  assert.strictEqual(
    wrapCodeLines('one\ntwo'),
    '<span class="fishhook-code-line">one</span><span class="fishhook-code-line">two</span>'
  );
});

test('keeps blank lines numbered instead of collapsing them', () => {
  const wrapped = wrapCodeLines('one\n\nthree');
  assert.strictEqual(wrapped.match(/class="fishhook-code-line"/g).length, 3);
  assert.ok(wrapped.includes('<span class="fishhook-code-line"></span>'));
});

test('drops the trailing empty line a code block usually ends with', () => {
  assert.strictEqual(
    wrapCodeLines('one\n'),
    '<span class="fishhook-code-line">one</span>'
  );
});

test('closes and reopens a highlight span that straddles a newline', () => {
  // `highlightCode` emits one span for a multi-line string literal; splitting on
  // the raw HTML would otherwise leave an unbalanced tag on each line.
  assert.strictEqual(
    wrapCodeLines('<span class="code-quote">"a\nb"</span>'),
    '<span class="fishhook-code-line"><span class="code-quote">"a</span></span>' +
      '<span class="fishhook-code-line"><span class="code-quote">b"</span></span>'
  );
});

test('leaves single-line highlight spans untouched', () => {
  assert.strictEqual(
    wrapCodeLines('GET <span class="code-quote">"/x"</span>'),
    '<span class="fishhook-code-line">GET <span class="code-quote">"/x"</span></span>'
  );
});

test('treats <br> as a line break and does not reopen void tags', () => {
  assert.strictEqual(
    wrapCodeLines('one<br>two'),
    '<span class="fishhook-code-line">one</span><span class="fishhook-code-line">two</span>'
  );
});

test('returns empty for empty input so an empty panel stays empty', () => {
  assert.strictEqual(wrapCodeLines(''), '');
  assert.strictEqual(wrapCodeLines(null), '');
});

// --- copy button -----------------------------------------------------------

const copyWin = loadContentScript('content/code-copy.js');
const { readCodeText } = copyWin.FishHookCodeCopy;

function fakePre(lineTexts, fallbackText) {
  return {
    textContent: fallbackText,
    querySelectorAll: () => (lineTexts || []).map((text) => ({ textContent: text })),
  };
}

test('rebuilds the copied text from the line wrappers, newlines included', () => {
  // The wrappers hold no newline characters of their own, so joining is the only
  // way back to the original block.
  assert.strictEqual(readCodeText(fakePre(['one', 'two', 'three'])), 'one\ntwo\nthree');
});

test('keeps blank lines when copying', () => {
  assert.strictEqual(readCodeText(fakePre(['one', '', 'three'])), 'one\n\nthree');
});

test('falls back to the raw text of a panel that has no line wrappers', () => {
  assert.strictEqual(readCodeText(fakePre([], 'plain\ntext')), 'plain\ntext');
  assert.strictEqual(readCodeText(null), '');
});
