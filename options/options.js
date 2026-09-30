'use strict';

const STORAGE_KEYS = {
  jiraUrl: 'fishhook.jiraBaseUrl',
  fisheyeUrl: 'fishhook.fisheyeBaseUrl',
  tsJiraUrl: 'fishhook.tsJiraBaseUrl',
  language: 'fishhook.language',
  autoLoadObjectives: 'fishhook.autoLoadObjectives',
  showDescriptionPanelFab: 'fishhook.showDescriptionPanelFab',
  linkIssueKeys: 'fishhook.linkIssueKeys',
  experimentalFeatures: 'fishhook.experimentalFeatures',
  contentFontSize: window.FishHookFontSize.STORAGE_KEY,
  reviewInbox: window.FishHookReviewInbox.ENABLED_STORAGE_KEY,
  reviewInboxInterval: window.FishHookReviewInbox.INTERVAL_STORAGE_KEY,
  popupShowShortcuts: window.FishHookPopupMenu.STORAGE_KEYS.shortcuts,
  popupShowCopyIssue: window.FishHookPopupMenu.STORAGE_KEYS.copyIssue,
  popupShowDescriptionPreview: window.FishHookPopupMenu.STORAGE_KEYS.descriptionPreview,
};

const fontSize = window.FishHookFontSize;
const reviewInbox = window.FishHookReviewInbox;
const popupMenu = window.FishHookPopupMenu;
const i18n = window.FishHookI18n;
const form = document.getElementById('settings-form');
const languageSelect = document.getElementById('language');
const jiraInput = document.getElementById('jira-url');
const fisheyeInput = document.getElementById('fisheye-url');
const tsJiraInput = document.getElementById('ts-jira-url');
const jiraError = document.getElementById('jira-url-error');
const fisheyeError = document.getElementById('fisheye-url-error');
const tsJiraError = document.getElementById('ts-jira-url-error');
const saveButton = document.getElementById('save-button');
const autoLoadObjectives = document.getElementById('auto-load-objectives');
const showDescPanelFab = document.getElementById('show-desc-panel-fab');
const linkIssueKeys = document.getElementById('link-issue-keys');
const experimentalFeatures = document.getElementById('experimental-features');
const fontSizeCard = document.querySelector('.font-size-card');
const contentFontSize = document.getElementById('content-font-size');
const reviewInboxToggle = document.getElementById('review-inbox');
const reviewInboxInterval = document.getElementById('review-inbox-interval');
const toastRoot = document.getElementById('toast-root');
// One toggle per popup item; each saves on its own like the other cards.
const popupMenuToggles = [
  {
    name: 'shortcuts',
    input: document.getElementById('popup-show-shortcuts'),
    storageKey: STORAGE_KEYS.popupShowShortcuts,
    shownToast: 'toast.popupShortcutsShown',
    hiddenToast: 'toast.popupShortcutsHidden',
  },
  {
    name: 'descriptionPreview',
    input: document.getElementById('popup-show-description-preview'),
    storageKey: STORAGE_KEYS.popupShowDescriptionPreview,
    shownToast: 'toast.popupDescriptionPreviewShown',
    hiddenToast: 'toast.popupDescriptionPreviewHidden',
  },
  {
    name: 'copyIssue',
    input: document.getElementById('popup-show-copy-issue'),
    storageKey: STORAGE_KEYS.popupShowCopyIssue,
    shownToast: 'toast.popupCopyIssueShown',
    hiddenToast: 'toast.popupCopyIssueHidden',
  },
];

let toastTimer = null;
let fontSizeSaveTimer = null;
let activeLanguage = i18n.AUTO_LANGUAGE;

// The range bounds live in the module, not in the markup, so the slider can
// never offer a size that `normalize` would clamp away. The default shows
// straight away instead of an empty output while storage is still loading.
contentFontSize.min = String(fontSize.MIN_PX);
contentFontSize.max = String(fontSize.MAX_PX);
setFontSizeValue(fontSize.DEFAULT_PX);
syncFontSizeCardVisibility();
reviewInbox.INTERVAL_OPTIONS.forEach((minutes) => {
  const option = document.createElement('option');
  option.value = String(minutes);
  reviewInboxInterval.appendChild(option);
});
reviewInboxInterval.value = String(reviewInbox.DEFAULT_INTERVAL_MINUTES);

function t(key) {
  return i18n.t(activeLanguage, key);
}

function applyLanguage(language) {
  activeLanguage = language || i18n.AUTO_LANGUAGE;
  const resolved = i18n.resolveLanguage(activeLanguage);
  document.documentElement.lang = resolved;
  document.title = `fishhook ${t('options.title')}`;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
  });
  Array.from(reviewInboxInterval.options).forEach((option) => {
    option.textContent = formatMinutes(option.value);
  });

  if (jiraInput.classList.contains('is-invalid')) {
    jiraError.textContent = t('options.jiraUrl.invalid');
  }
  if (fisheyeInput.classList.contains('is-invalid')) {
    fisheyeError.textContent = t('options.fisheyeUrl.invalid');
  }
  if (tsJiraInput.classList.contains('is-invalid')) {
    tsJiraError.textContent = t('options.tsJiraUrl.invalid');
  }
}

// `keepPath` keeps a context path such as `https://tech.example.com/jira`,
// which the TS Jira path needs; Jira and Fisheye stay host-only.
function normalizeBaseUrl(raw, options = {}) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (!url.hostname || !/^https?:$/.test(url.protocol)) return null;
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
  url.hash = '';
  url.search = '';
  if (options.keepPath) {
    url.pathname = url.pathname.replace(/\/+$/, '');
  } else {
    url.pathname = '';
  }
  return url.toString().replace(/\/$/, '');
}

function validateBaseUrl(input, errorEl, message, options = {}) {
  const normalized = normalizeBaseUrl(input.value, options);
  const isValid = Boolean(normalized);
  input.classList.toggle('is-invalid', !isValid);
  input.setAttribute('aria-invalid', String(!isValid));
  errorEl.textContent = isValid ? '' : message;
  return normalized;
}

// The TS Jira path is optional: empty means TS keys fall back to the main Jira.
function validateTsJiraUrl() {
  if (!tsJiraInput.value.trim()) {
    clearFieldError(tsJiraInput, tsJiraError);
    return '';
  }
  return validateBaseUrl(tsJiraInput, tsJiraError, t('options.tsJiraUrl.invalid'), {
    keepPath: true,
  });
}

function formatMinutes(minutes) {
  return t('options.reviewInbox.minutes').replace('{minutes}', String(minutes));
}

// The interval only matters while the inbox is on; a disabled select says so
// without hiding the choice the user already made.
function syncReviewInboxIntervalState() {
  reviewInboxInterval.disabled = !reviewInboxToggle.checked;
}

function clearFieldError(input, errorEl) {
  input.classList.remove('is-invalid');
  input.setAttribute('aria-invalid', 'false');
  errorEl.textContent = '';
}

// The card only exists while the experimental flag is on. Hiding it rather than
// disabling the slider keeps the experiment list the single place that says what
// the flag currently covers.
function syncFontSizeCardVisibility() {
  fontSizeCard.hidden = !experimentalFeatures.checked;
}

function setFontSizeValue(raw) {
  const px = fontSize.normalize(raw);
  contentFontSize.value = String(px);
  return px;
}

// Holding a spinner button repeats, and each repeat is one more sync storage
// write (and one more toast). The save waits for the value to settle instead.
function scheduleFontSizeSave(px) {
  window.clearTimeout(fontSizeSaveTimer);
  fontSizeSaveTimer = window.setTimeout(async () => {
    try {
      await chrome.storage.sync.set({ [STORAGE_KEYS.contentFontSize]: px });
      showToast(t('toast.contentFontSizeSaved').replace('{size}', String(px)), 'success');
    } catch (_) {
      showToast(t('toast.saveFailed'), 'error');
    }
  }, 400);
}

function showToast(message, kind = 'success') {
  window.clearTimeout(toastTimer);
  toastRoot.innerHTML = '';

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.dataset.kind = kind;
  toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');

  const text = document.createElement('p');
  text.className = 'toast-message';
  text.textContent = message;

  const close = document.createElement('button');
  close.className = 'toast-close';
  close.type = 'button';
  close.setAttribute('aria-label', t('toast.close'));
  close.textContent = 'x';
  close.addEventListener('click', () => {
    window.clearTimeout(toastTimer);
    toastRoot.innerHTML = '';
  });

  toast.append(text, close);
  toastRoot.appendChild(toast);

  toastTimer = window.setTimeout(
    () => {
      toastRoot.innerHTML = '';
    },
    kind === 'error' ? 4600 : 3000
  );
}

async function loadSettings() {
  try {
    const data = await chrome.storage.sync.get(Object.values(STORAGE_KEYS));
    activeLanguage = data[STORAGE_KEYS.language] || i18n.AUTO_LANGUAGE;
    languageSelect.value = activeLanguage;
    applyLanguage(activeLanguage);
    jiraInput.value = data[STORAGE_KEYS.jiraUrl] || '';
    fisheyeInput.value = data[STORAGE_KEYS.fisheyeUrl] || '';
    tsJiraInput.value = data[STORAGE_KEYS.tsJiraUrl] || '';
    autoLoadObjectives.checked = data[STORAGE_KEYS.autoLoadObjectives] === true;
    showDescPanelFab.checked = data[STORAGE_KEYS.showDescriptionPanelFab] === true;
    // Default on, unlike the toggles above: an absent value means the user has
    // never seen this setting, and linking is the behavior they want by then.
    linkIssueKeys.checked = data[STORAGE_KEYS.linkIssueKeys] !== false;
    // Default off: an absent value must not read as enabled.
    experimentalFeatures.checked = data[STORAGE_KEYS.experimentalFeatures] === true;
    setFontSizeValue(data[STORAGE_KEYS.contentFontSize]);
    syncFontSizeCardVisibility();
    reviewInboxToggle.checked = reviewInbox.isEnabled(data[STORAGE_KEYS.reviewInbox]);
    reviewInboxInterval.value = String(
      reviewInbox.normalizeInterval(data[STORAGE_KEYS.reviewInboxInterval])
    );
    syncReviewInboxIntervalState();
    popupMenuToggles.forEach(({ name, input, storageKey }) => {
      input.checked = popupMenu.isEnabled(name, data[storageKey]);
    });
    clearFieldError(jiraInput, jiraError);
    clearFieldError(fisheyeInput, fisheyeError);
    clearFieldError(tsJiraInput, tsJiraError);
  } catch (error) {
    showToast(t('toast.loadFailed'), 'error');
  }
}

async function saveSettings(event) {
  event.preventDefault();

  const jiraUrl = validateBaseUrl(jiraInput, jiraError, t('options.jiraUrl.invalid'));
  if (!jiraUrl) {
    showToast(t('toast.invalidJiraUrl'), 'error');
    jiraInput.focus();
    return;
  }

  const fisheyeUrl = validateBaseUrl(
    fisheyeInput,
    fisheyeError,
    t('options.fisheyeUrl.invalid')
  );
  if (!fisheyeUrl) {
    showToast(t('toast.invalidFisheyeUrl'), 'error');
    fisheyeInput.focus();
    return;
  }

  const tsJiraUrl = validateTsJiraUrl();
  if (tsJiraUrl === null) {
    showToast(t('toast.invalidTsJiraUrl'), 'error');
    tsJiraInput.focus();
    return;
  }

  saveButton.disabled = true;
  saveButton.textContent = t('options.saving');

  try {
    await chrome.storage.sync.set({
      [STORAGE_KEYS.jiraUrl]: jiraUrl,
      [STORAGE_KEYS.fisheyeUrl]: fisheyeUrl,
      [STORAGE_KEYS.tsJiraUrl]: tsJiraUrl,
      [STORAGE_KEYS.language]: languageSelect.value,
      [STORAGE_KEYS.autoLoadObjectives]: autoLoadObjectives.checked,
      [STORAGE_KEYS.showDescriptionPanelFab]: showDescPanelFab.checked,
      [STORAGE_KEYS.linkIssueKeys]: linkIssueKeys.checked,
      [STORAGE_KEYS.experimentalFeatures]: experimentalFeatures.checked,
      [STORAGE_KEYS.contentFontSize]: fontSize.normalize(contentFontSize.value),
      [STORAGE_KEYS.reviewInbox]: reviewInboxToggle.checked,
      [STORAGE_KEYS.reviewInboxInterval]: reviewInbox.normalizeInterval(reviewInboxInterval.value),
      ...Object.fromEntries(
        popupMenuToggles.map(({ input, storageKey }) => [storageKey, input.checked])
      ),
    });
    jiraInput.value = jiraUrl;
    fisheyeInput.value = fisheyeUrl;
    tsJiraInput.value = tsJiraUrl;
    clearFieldError(jiraInput, jiraError);
    clearFieldError(fisheyeInput, fisheyeError);
    clearFieldError(tsJiraInput, tsJiraError);
    showToast(t('toast.saved'), 'success');
  } catch (error) {
    showToast(t('toast.saveFailed'), 'error');
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = t('options.save');
  }
}

form.addEventListener('submit', saveSettings);
autoLoadObjectives.addEventListener('change', async () => {
  const enabled = autoLoadObjectives.checked;
  try {
    await chrome.storage.sync.set({
      [STORAGE_KEYS.autoLoadObjectives]: enabled,
    });
    showToast(
      enabled ? t('toast.autoLoadObjectivesEnabled') : t('toast.autoLoadObjectivesDisabled'),
      'success'
    );
  } catch (_) {
    autoLoadObjectives.checked = !enabled;
    showToast(t('toast.saveFailed'), 'error');
  }
});
showDescPanelFab.addEventListener('change', async () => {
  const enabled = showDescPanelFab.checked;
  try {
    await chrome.storage.sync.set({
      [STORAGE_KEYS.showDescriptionPanelFab]: enabled,
    });
    showToast(
      enabled ? t('toast.descPanelFabEnabled') : t('toast.descPanelFabDisabled'),
      'success'
    );
  } catch (_) {
    showDescPanelFab.checked = !enabled;
    showToast(t('toast.saveFailed'), 'error');
  }
});
linkIssueKeys.addEventListener('change', async () => {
  const enabled = linkIssueKeys.checked;
  try {
    await chrome.storage.sync.set({
      [STORAGE_KEYS.linkIssueKeys]: enabled,
    });
    showToast(
      enabled ? t('toast.linkIssueKeysEnabled') : t('toast.linkIssueKeysDisabled'),
      'success'
    );
  } catch (_) {
    linkIssueKeys.checked = !enabled;
    showToast(t('toast.saveFailed'), 'error');
  }
});
reviewInboxToggle.addEventListener('change', async () => {
  const enabled = reviewInboxToggle.checked;
  syncReviewInboxIntervalState();
  try {
    await chrome.storage.sync.set({ [STORAGE_KEYS.reviewInbox]: enabled });
    showToast(
      enabled ? t('toast.reviewInboxEnabled') : t('toast.reviewInboxDisabled'),
      'success'
    );
  } catch (_) {
    reviewInboxToggle.checked = !enabled;
    syncReviewInboxIntervalState();
    showToast(t('toast.saveFailed'), 'error');
  }
});
popupMenuToggles.forEach(({ input, storageKey, shownToast, hiddenToast }) => {
  input.addEventListener('change', async () => {
    const enabled = input.checked;
    try {
      await chrome.storage.sync.set({ [storageKey]: enabled });
      showToast(t(enabled ? shownToast : hiddenToast), 'success');
    } catch (_) {
      input.checked = !enabled;
      showToast(t('toast.saveFailed'), 'error');
    }
  });
});
reviewInboxInterval.addEventListener('change', async () => {
  const minutes = reviewInbox.normalizeInterval(reviewInboxInterval.value);
  try {
    await chrome.storage.sync.set({ [STORAGE_KEYS.reviewInboxInterval]: minutes });
    showToast(
      t('toast.reviewInboxIntervalSaved').replace('{minutes}', String(minutes)),
      'success'
    );
  } catch (_) {
    showToast(t('toast.saveFailed'), 'error');
  }
});
experimentalFeatures.addEventListener('change', async () => {
  const enabled = experimentalFeatures.checked;
  syncFontSizeCardVisibility();
  try {
    await chrome.storage.sync.set({
      [STORAGE_KEYS.experimentalFeatures]: enabled,
    });
    showToast(
      enabled ? t('toast.experimentalEnabled') : t('toast.experimentalDisabled'),
      'success'
    );
  } catch (_) {
    experimentalFeatures.checked = !enabled;
    syncFontSizeCardVisibility();
    showToast(t('toast.saveFailed'), 'error');
  }
});
// `input` covers the spinner buttons and the arrow keys, which only ever produce
// whole numbers inside the range. Typing goes through here too, and a half-typed
// value is ignored rather than clamped: the `1` of `16` would otherwise save as
// 12px and raise a toast before the second digit arrives.
contentFontSize.addEventListener('input', () => {
  const raw = contentFontSize.value.trim();
  const px = Number(raw);
  if (!/^\d+$/.test(raw)) return;
  if (px !== fontSize.normalize(px)) return;
  scheduleFontSizeSave(px);
});
// `change` is the end of a typed edit (blur or Enter). That is the point where a
// half-typed or out-of-range number can be clamped back into the field without
// fighting the user.
contentFontSize.addEventListener('change', () => {
  scheduleFontSizeSave(setFontSizeValue(contentFontSize.value));
});
languageSelect.addEventListener('change', async () => {
  applyLanguage(languageSelect.value);
  try {
    await i18n.setStoredLanguage(languageSelect.value);
    showToast(t('toast.languageChanged'), 'success');
  } catch (_) {
    showToast(t('toast.saveFailed'), 'error');
  }
});
jiraInput.addEventListener('input', () => clearFieldError(jiraInput, jiraError));
fisheyeInput.addEventListener('input', () => clearFieldError(fisheyeInput, fisheyeError));
tsJiraInput.addEventListener('input', () => clearFieldError(tsJiraInput, tsJiraError));
jiraInput.addEventListener('change', () => {
  validateBaseUrl(jiraInput, jiraError, t('options.jiraUrl.invalid'));
});
fisheyeInput.addEventListener('change', () => {
  validateBaseUrl(fisheyeInput, fisheyeError, t('options.fisheyeUrl.invalid'));
});
jiraInput.addEventListener('blur', () => {
  validateBaseUrl(jiraInput, jiraError, t('options.jiraUrl.invalid'));
});
fisheyeInput.addEventListener('blur', () => {
  validateBaseUrl(fisheyeInput, fisheyeError, t('options.fisheyeUrl.invalid'));
});
tsJiraInput.addEventListener('change', validateTsJiraUrl);
tsJiraInput.addEventListener('blur', validateTsJiraUrl);
applyLanguage(activeLanguage);
loadSettings();
