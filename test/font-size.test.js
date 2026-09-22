'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const fontSize = require('../src/font-size.js');

const ROOT = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

test('an unset or unusable value falls back to the size the panel always had', () => {
  assert.strictEqual(fontSize.DEFAULT_PX, 13);
  assert.strictEqual(fontSize.normalize(undefined), 13);
  assert.strictEqual(fontSize.normalize(null), 13);
  assert.strictEqual(fontSize.normalize(''), 13);
  assert.strictEqual(fontSize.normalize('large'), 13);
  assert.strictEqual(fontSize.normalize(NaN), 13);
  assert.strictEqual(fontSize.normalize({}), 13);
});

test('values outside the slider range are clamped, not honored', () => {
  // A value synced from another build must never put an unreadable size on the
  // page, so the bounds live here rather than only in the markup.
  assert.strictEqual(fontSize.normalize(0), fontSize.MIN_PX);
  assert.strictEqual(fontSize.normalize(-40), fontSize.MIN_PX);
  assert.strictEqual(fontSize.normalize(11), fontSize.MIN_PX);
  assert.strictEqual(fontSize.normalize(21), fontSize.MAX_PX);
  assert.strictEqual(fontSize.normalize(9999), fontSize.MAX_PX);
});

test('in-range values survive, including the string a range input hands over', () => {
  assert.strictEqual(fontSize.normalize(12), 12);
  assert.strictEqual(fontSize.normalize(16), 16);
  assert.strictEqual(fontSize.normalize(20), 20);
  assert.strictEqual(fontSize.normalize('16'), 16);
  assert.strictEqual(fontSize.normalize(' 16 '), 16);
  // Fractions would make the em ratios land on half pixels.
  assert.strictEqual(fontSize.normalize(15.4), 15);
  assert.strictEqual(fontSize.normalize(15.6), 16);
});

test('apply writes the clamped size onto the document root', () => {
  const calls = [];
  const doc = {
    documentElement: {
      style: {
        setProperty(name, value) {
          calls.push([name, value]);
        },
      },
    },
  };

  assert.strictEqual(fontSize.apply(doc, '17'), 17);
  assert.strictEqual(fontSize.apply(doc, 99), fontSize.MAX_PX);
  assert.deepStrictEqual(calls, [
    [fontSize.CSS_VARIABLE, '17px'],
    [fontSize.CSS_VARIABLE, `${fontSize.MAX_PX}px`],
  ]);
});

test('apply survives a document without a root element', () => {
  assert.strictEqual(fontSize.apply(undefined, 15), 15);
  assert.strictEqual(fontSize.apply({}, 15), 15);
});

test('clear removes the variable rather than writing the default into it', () => {
  // Turning the experimental flag off has to leave the page as if the feature
  // had never run, which means the CSS fallback - not an inline 13px.
  const removed = [];
  const doc = {
    documentElement: {
      style: {
        setProperty() {
          assert.fail('clear must not write a value');
        },
        removeProperty(name) {
          removed.push(name);
        },
      },
    },
  };

  fontSize.clear(doc);
  assert.deepStrictEqual(removed, [fontSize.CSS_VARIABLE]);
  // Same tolerance as apply: no document, no throw.
  fontSize.clear(undefined);
  fontSize.clear({});
});

test('the feature is gated behind the experimental flag', () => {
  const script = read('content/fisheye-content.js');
  const init = script.slice(
    script.indexOf('async function initContentFontSize()'),
    script.indexOf('async function initIssueLinkFeature()')
  );
  assert.ok(init.includes('EXPERIMENTAL_FEATURES_KEY'), 'the flag must be read here');
  // Both keys have to re-run the sync: flipping the flag with no size change
  // still has to take the variable away.
  assert.ok(init.includes('changes[EXPERIMENTAL_FEATURES_KEY]'));
  assert.ok(init.includes('changes[FONT_SIZE.STORAGE_KEY]'));

  const options = read('options/options.html');
  // The experiment list is what tells the user the flag covers this.
  assert.ok(options.includes('options.experimental.items.contentFontSize'));
  assert.ok(options.includes('class="settings-card font-size-card"'));
  // A number field with spinners, not a slider - the value is a two digit
  // number the user wants to land on exactly.
  assert.match(options, /id="content-font-size"[^>]*\n\s*type="number"/);
  assert.ok(!options.includes("type=\"range\""));

  const messages = read('src/i18n/i18n.js');
  assert.strictEqual(
    messages.split("'options.experimental.items.contentFontSize'").length - 1,
    2,
    'the experiment name needs both an en and a ko string'
  );
});

test('the module is registered as a content script and on the options page', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.includes('src/font-size.js'));
  // fisheye-content.js reads `window.FishHookFontSize`, so the module has to be
  // in the list before it.
  assert.ok(
    scripts.indexOf('src/font-size.js') < scripts.indexOf('content/fisheye-content.js')
  );
  assert.ok(read('options/options.html').includes('src="../src/font-size.js"'));
});

test('the rendered content sizes are all relative to the one CSS variable', () => {
  const css = read('content/fisheye-content.css') + read('content/desc-panel.css');

  // Both render targets — the floating panel body and the Objectives injection.
  assert.ok(
    css.includes('.fishhook-desc-panel__body {') &&
      /\.fishhook-desc-panel__body \{[^}]*var\(--fishhook-content-font-size, 13px\)/s.test(css)
  );
  assert.ok(
    /\.fishhook-objectives-inject\.markup \{[^}]*var\(--fishhook-content-font-size, 13px\)/s.test(
      css
    )
  );

  // Heading ratios against the 13px base, so h1 stays the tallest at every size.
  const headingEm = ['1.54em', '1.38em', '1.23em', '1.08em', '1em', '0.92em'];
  const ratios = headingEm.map((value) => Number.parseFloat(value));
  for (let i = 1; i < ratios.length; i += 1) {
    assert.ok(ratios[i] < ratios[i - 1], `h${i + 1} must be smaller than h${i}`);
  }
  for (const [index, em] of headingEm.entries()) {
    const level = `h${index + 1}`;
    const rule = new RegExp(
      `\\.fishhook-objectives-inject\\.markup ${level},\\s*\\.fishhook-objectives-body--adf ${level} \\{\\s*font-size: ${em.replace('.', '\\.')} !important;`
    );
    assert.ok(rule.test(css), `${level} must be sized in em`);
  }

  // An absolute px left on a heading or the code block would stay put while the
  // body around it grew.
  assert.ok(!/\.fishhook-objectives-(?:inject\.markup|body--adf) h[1-6],?[^{]*\{[^}]*font-size: \d+px/s.test(css));
});
