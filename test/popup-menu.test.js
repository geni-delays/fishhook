'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const popupMenu = require('../src/popup-menu.js');

const ROOT = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

// i18n.js only registers itself on `window`, the way popup and options load it.
function loadI18n() {
  const context = { window: {}, navigator: { language: 'en' } };
  vm.runInNewContext(read('src/i18n/i18n.js'), context);
  return context.window.FishHookI18n;
}
const KEYS = popupMenu.STORAGE_KEYS;
const URLS = {
  'fishhook.jiraBaseUrl': 'https://jira.example.com',
  'fishhook.fisheyeBaseUrl': 'https://fisheye.example.com',
};

test('shortcuts start on, preview and copy start off', () => {
  assert.strictEqual(popupMenu.isEnabled('shortcuts', undefined), true);
  assert.strictEqual(popupMenu.isEnabled('descriptionPreview', undefined), false);
  assert.strictEqual(popupMenu.isEnabled('copyIssue', undefined), false);

  assert.deepStrictEqual(popupMenu.resolve(URLS), {
    shortcuts: [
      { id: 'jira', url: 'https://jira.example.com/' },
      { id: 'fisheye', url: 'https://fisheye.example.com/' },
    ],
    copyIssue: false,
    descriptionPreview: false,
  });
});

test('a stored boolean wins over the default in both directions', () => {
  for (const name of ['shortcuts', 'descriptionPreview', 'copyIssue']) {
    assert.strictEqual(popupMenu.isEnabled(name, true), true, name);
    assert.strictEqual(popupMenu.isEnabled(name, false), false, name);
  }
});

test('a non-boolean value synced from another build reads as never set', () => {
  for (const raw of [null, 'true', 1, 0, {}]) {
    assert.strictEqual(popupMenu.isEnabled('shortcuts', raw), true, String(raw));
    assert.strictEqual(popupMenu.isEnabled('copyIssue', raw), false, String(raw));
  }
});

test('each toggle hides only its own item', () => {
  const menu = popupMenu.resolve({
    ...URLS,
    [KEYS.shortcuts]: false,
    [KEYS.copyIssue]: false,
    [KEYS.descriptionPreview]: true,
  });
  assert.deepStrictEqual(menu.shortcuts, []);
  assert.strictEqual(menu.copyIssue, false);
  assert.strictEqual(menu.descriptionPreview, true);

  const copyOn = popupMenu.resolve({ ...URLS, [KEYS.copyIssue]: true });
  assert.strictEqual(copyOn.shortcuts.length, 2);
  assert.strictEqual(copyOn.copyIssue, true);
  assert.strictEqual(copyOn.descriptionPreview, false);
});

test('a shortcut without a configured URL is left out, not shown dead', () => {
  assert.deepStrictEqual(popupMenu.resolve({}).shortcuts, []);
  assert.deepStrictEqual(
    popupMenu.resolve({ 'fishhook.fisheyeBaseUrl': 'https://fisheye.example.com' }).shortcuts,
    [{ id: 'fisheye', url: 'https://fisheye.example.com/' }]
  );
  assert.deepStrictEqual(popupMenu.resolve(null).shortcuts, []);
});

test('only an http(s) URL becomes a tab', () => {
  // A value synced from another build skipped this build's validation.
  assert.strictEqual(popupMenu.toShortcutUrl('javascript:alert(1)'), '');
  assert.strictEqual(popupMenu.toShortcutUrl('file:///etc/passwd'), '');
  assert.strictEqual(popupMenu.toShortcutUrl('jira.example.com'), '');
  assert.strictEqual(popupMenu.toShortcutUrl('   '), '');
  assert.strictEqual(popupMenu.toShortcutUrl(42), '');
  assert.strictEqual(
    popupMenu.toShortcutUrl(' http://localhost:8080 '),
    'http://localhost:8080/'
  );
});

test('READ_KEYS covers every value resolve() looks at', () => {
  for (const key of [...Object.values(KEYS), ...Object.keys(URLS)]) {
    assert.ok(popupMenu.READ_KEYS.includes(key), key);
  }
});

test('popup and options pages load the module before the script that uses it', () => {
  for (const [page, script] of [
    ['popup/popup.html', 'popup.js'],
    ['options/options.html', 'options.js'],
  ]) {
    const html = read(page);
    const moduleAt = html.indexOf('../src/popup-menu.js');
    assert.ok(moduleAt > -1, `${page} loads popup-menu.js`);
    assert.ok(moduleAt < html.indexOf(`src="${script}"`), `${page} loads it before ${script}`);
  }
});

test('every popup menu string exists in both languages', () => {
  const keys = [
    'popup.openJira',
    'popup.openFisheye',
    'options.popupMenu.label',
    'options.popupMenu.shortcuts',
    'options.popupMenu.descriptionPreview',
    'options.popupMenu.copyIssue',
    'options.popupMenu.hint',
    'toast.popupShortcutsShown',
    'toast.popupShortcutsHidden',
    'toast.popupDescriptionPreviewShown',
    'toast.popupDescriptionPreviewHidden',
    'toast.popupCopyIssueShown',
    'toast.popupCopyIssueHidden',
  ];
  const i18n = loadI18n();
  for (const language of ['en', 'ko']) {
    for (const key of keys) {
      assert.notStrictEqual(i18n.t(language, key), key, `${language}: ${key}`);
    }
  }
});
