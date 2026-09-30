'use strict';

// The src/ modules have real dependencies on each other, but with no bundler the
// only thing enforcing their order is the importScripts() list in background.js.
// Get that order wrong and everything still passes here — the failure shows up
// only when Chrome loads the service worker. These tests pin the order.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

// module file -> the globals it reads at load time.
const DEPENDS_ON = {
  'src/adf-html.js': [],
  'src/adf-markdown.js': [],
  'src/jira-html.js': [],
  'src/jira-media.js': ['src/jira-html.js'],
  'src/jira-adf-restore.js': ['src/jira-media.js', 'src/adf-html.js', 'src/adf-markdown.js'],
  'src/jira-issue-parse.js': ['src/jira-html.js', 'src/jira-media.js', 'src/jira-adf-restore.js'],
  'src/review-inbox.js': [],
};

const EXPORTED_GLOBAL = {
  'src/adf-html.js': 'FishHookAdfHtml',
  'src/adf-markdown.js': 'FishHookAdfMarkdown',
  'src/jira-html.js': 'FishHookJiraHtml',
  'src/jira-media.js': 'FishHookJiraMedia',
  'src/jira-adf-restore.js': 'FishHookJiraAdfRestore',
  'src/jira-issue-parse.js': 'FishHookJiraIssueParse',
  'src/review-inbox.js': 'FishHookReviewInbox',
};

function importScriptsList() {
  const source = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  return Array.from(source.matchAll(/importScripts\('([^']+)'\)/g)).map((m) => m[1]);
}

test('background.js imports every src module the pipeline needs', () => {
  assert.deepStrictEqual(importScriptsList().slice().sort(), Object.keys(DEPENDS_ON).sort());
});

test('every module is imported after the modules it depends on', () => {
  const order = importScriptsList();
  for (const [file, deps] of Object.entries(DEPENDS_ON)) {
    for (const dep of deps) {
      assert.ok(
        order.indexOf(dep) < order.indexOf(file),
        `${dep} must be imported before ${file}`
      );
    }
  }
});

test('loading in that order registers each module global', () => {
  // A bare service-worker-ish context: no require(), so each module has to take
  // the `root.FishHook*` branch of its UMD header — the path Chrome actually uses.
  const sandbox = { console, URL, Blob, atob, btoa };
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);

  for (const file of importScriptsList()) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
    const name = EXPORTED_GLOBAL[file];
    assert.strictEqual(typeof sandbox[name], 'object', `${file} did not register ${name}`);
  }

  // The seam that only works when jira-media resolved jira-html from the root.
  assert.strictEqual(
    typeof sandbox.FishHookJiraIssueParse.parseIssueDescription,
    'function'
  );
  assert.ok(
    sandbox.FishHookJiraMedia.createMediaElementHtml(
      { id: 7, filename: 'shot.png', mimeType: 'image/png' },
      'https://acme.atlassian.net'
    ).includes('fishhook-jira-image')
  );
});
