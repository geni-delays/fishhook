'use strict';

const JIRA_URL_STORAGE_KEY = 'fishhook.jiraBaseUrl';

const i18n = window.FishHookI18n;
const issueKeyUtil = window.FishHookIssueKey;
const adfMarkdown = window.FishHookAdfMarkdown;
const popupMenu = window.FishHookPopupMenu;
const openOptionsButton = document.getElementById('open-options');
const showDescriptionButton = document.getElementById('show-description');
const copyIssueButton = document.getElementById('copy-issue');
const shortcutRow = document.getElementById('shortcuts');
const shortcutButtons = {
  jira: document.getElementById('open-jira'),
  fisheye: document.getElementById('open-fisheye'),
};
let activeLanguage = i18n.AUTO_LANGUAGE;
let copiedLabelTimer = null;

function t(key) {
  return i18n.t(activeLanguage, key);
}

function applyPopupLanguage(language) {
  activeLanguage = language;
  const resolved = i18n.resolveLanguage(language);
  document.documentElement.lang = resolved;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = i18n.t(language, el.dataset.i18n);
  });
}

function describePreviewError(res, lastErrorMsg) {
  if (lastErrorMsg === 'UNSUPPORTED_PAGE' || res?.error === 'UNSUPPORTED_PAGE') {
    return t('popup.errors.unsupportedPage');
  }
  if (
    lastErrorMsg &&
    (/Receiving end does not exist|Could not establish connection/i.test(lastErrorMsg) || !res)
  ) {
    return t('popup.errors.connectionFailed').replace('{detail}', lastErrorMsg || '');
  }
  if (res?.error === 'ISSUE_KEY_NOT_FOUND') {
    return t('popup.errors.issueKeyNotFound');
  }
  if (res?.error === 'JIRA_URL_NOT_CONFIGURED') {
    return t('popup.errors.jiraUrlRequired');
  }
  if (res?.error === 'JIRA_ISSUE_NOT_FOUND') {
    return t('popup.errors.issueNotFound').replace('{key}', res.issueKey || '');
  }
  if (res?.error === 'JIRA_UNREACHABLE') {
    return t('popup.errors.jiraUnreachable');
  }
  if (res?.error === 'DESCRIPTION_NOT_FOUND') {
    return t('popup.errors.descriptionNotFound');
  }
  if (res?.error === 'JIRA_LOGIN_REQUIRED' || res?.error === 'JIRA_PERMISSION_REQUIRED') {
    return t('popup.errors.loginRequired');
  }
  if (res?.error === 'PREVIEW_ERROR') {
    const hint = res.detail ? `\n\n(${res.detail})` : '';
    return t('popup.errors.previewError') + hint;
  }
  const extra = lastErrorMsg ? `\n\n(${lastErrorMsg})` : '';
  return t('popup.errors.generic') + extra;
}

async function sendToContent(tab, message) {
  if (!tab?.id) {
    return { res: null, lastError: 'NO_TAB' };
  }

  const url = String(tab.url || '');
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return { res: null, lastError: 'UNSUPPORTED_PAGE' };
  }

  try {
    const res = await chrome.tabs.sendMessage(tab.id, message);
    const lastErrorMsg = chrome.runtime.lastError?.message || '';
    if (lastErrorMsg && res === undefined) {
      throw new Error(lastErrorMsg);
    }
    return { res, lastError: lastErrorMsg };
  } catch (firstErr) {
    return {
      res: null,
      lastError: firstErr && firstErr.message ? String(firstErr.message) : String(firstErr),
    };
  }
}

function describeCopyError(res, lastErrorMsg) {
  if (lastErrorMsg === 'UNSUPPORTED_PAGE' || res?.error === 'UNSUPPORTED_PAGE') {
    return t('popup.errors.copyUnsupportedPage');
  }
  if (res?.error === 'COPY_FAILED') {
    return t('popup.errors.copyFailed');
  }
  return describePreviewError(res, lastErrorMsg);
}

async function getJiraBaseUrl() {
  try {
    const data = await chrome.storage.sync.get(JIRA_URL_STORAGE_KEY);
    return data[JIRA_URL_STORAGE_KEY] || '';
  } catch (_) {
    return '';
  }
}

// A Jira tab carries the key in its own URL; a Fisheye review page needs the
// content script, which digs the key out of the review title.
async function resolveIssueKey(tab) {
  const url = String(tab.url || '');
  const jiraBaseUrl = await getJiraBaseUrl();

  if (jiraBaseUrl && issueKeyUtil.isSameOrigin(url, jiraBaseUrl)) {
    const issueKey = issueKeyUtil.parseJiraIssueKeyFromUrl(url);
    // On Jira but not on an issue (dashboard, board with nothing selected):
    // "open an issue" is better guidance than "no key on this Fisheye page".
    return issueKey
      ? { res: { ok: true, issueKey }, lastError: '' }
      : { res: { ok: false, error: 'UNSUPPORTED_PAGE' }, lastError: '' };
  }

  return sendToContent(tab, { type: 'FISHHOOK_GET_ISSUE_KEY' });
}

async function fetchIssueContent(issueKey) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(
        {
          type: 'FISHHOOK_FETCH_JIRA_CONTENT',
          issueKey,
          includeVideo: false,
          includeMarkdown: true,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(response || { ok: false, error: 'NO_RESPONSE' });
        }
      );
    } catch (error) {
      resolve({ ok: false, error: String(error) });
    }
  });
}

// `navigator.clipboard` needs a focused document; the popup has focus during the
// click, but a denied permission still has to land somewhere.
async function copyToClipboard(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch (_) {
    // Fall through to the textarea path.
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', 'readonly');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch (_) {
    return false;
  }
}

// Label swap alone is easy to miss on a 300px popup, and a toast inside the
// popup dies with the popup - so the confirmation goes on the page.
function flashCopied(tab) {
  window.clearTimeout(copiedLabelTimer);
  copyIssueButton.textContent = t('popup.copied');
  copiedLabelTimer = window.setTimeout(() => {
    copyIssueButton.textContent = t('popup.copyIssue');
  }, 1200);

  // Best effort: a tab without the content script still got its copy.
  sendToContent(tab, {
    type: 'FISHHOOK_SHOW_TOAST',
    message: t('popup.copiedToast'),
    kind: 'success',
  }).catch(() => {});
}

function copyLabels() {
  return {
    issueType: t('copy.issueType'),
    status: t('copy.status'),
    fixVersions: t('copy.fixVersions'),
    affectsVersions: t('copy.affectsVersions'),
    tsIssue: t('copy.tsIssue'),
    noDescription: t('copy.noDescription'),
  };
}

// The HTML starts with every optional item hidden: that is what an unconfigured
// install shows, so a slow storage read never flashes an item that is about to
// disappear.
async function applyPopupMenu() {
  let data = {};
  try {
    data = await chrome.storage.sync.get(popupMenu.READ_KEYS);
  } catch (_) {
    // Keep the defaults: the popup is still usable without its shortcuts.
  }
  const menu = popupMenu.resolve(data);
  const urls = new Map(menu.shortcuts.map((shortcut) => [shortcut.id, shortcut.url]));
  Object.entries(shortcutButtons).forEach(([id, button]) => {
    button.hidden = !urls.has(id);
    button.dataset.url = urls.get(id) || '';
  });
  shortcutRow.hidden = urls.size === 0;
  showDescriptionButton.hidden = !menu.descriptionPreview;
  copyIssueButton.hidden = !menu.copyIssue;
}

i18n.getStoredLanguage().then(applyPopupLanguage);
applyPopupMenu();

Object.values(shortcutButtons).forEach((button) => {
  button.addEventListener('click', () => {
    if (!button.dataset.url) return;
    chrome.tabs.create({ url: button.dataset.url });
    window.close();
  });
});

openOptionsButton.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

showDescriptionButton.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    alert(t('popup.errors.noTab'));
    return;
  }

  const { res, lastError } = await sendToContent(tab, {
    type: 'FISHHOOK_SHOW_DESCRIPTION_PREVIEW',
  });
  if (!res || !res.ok) {
    alert(describePreviewError(res, lastError));
    return;
  }
  window.close();
});

copyIssueButton.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    alert(t('popup.errors.noTab'));
    return;
  }

  copyIssueButton.disabled = true;
  try {
    const { res: keyRes, lastError } = await resolveIssueKey(tab);
    if (!keyRes || !keyRes.ok) {
      alert(describeCopyError(keyRes, lastError));
      return;
    }

    const content = await fetchIssueContent(keyRes.issueKey);
    if (!content.ok) {
      alert(describeCopyError(content, ''));
      return;
    }

    const markdown = adfMarkdown.buildIssueMarkdown(
      { ...content, issueTitle: content.issueTitle || keyRes.issueTitle },
      copyLabels()
    );
    if (!(await copyToClipboard(markdown))) {
      alert(describeCopyError({ error: 'COPY_FAILED' }, ''));
      return;
    }
    flashCopied(tab);
  } finally {
    copyIssueButton.disabled = false;
  }
});
