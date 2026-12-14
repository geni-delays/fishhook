(function () {
  'use strict';

  if (window.__fishhookFisheyeContentLoaded) return;
  window.__fishhookFisheyeContentLoaded = true;

  const BUTTON_CLASS = 'fishhook-objectives-button';
  const ICON_CLASS = 'fishhook-objectives-button__icon';
  const FALLBACK_CLASS = 'fishhook-objectives-button--fallback';
  const OBJECTIVES_HEADING_SELECTOR = 'h4.overview-heading';
  const OBJECTIVES_EDIT_SELECTOR = 'a.edit-objectives.edit-link, a.edit-objectives';
  const FISHEYE_URL_STORAGE_KEY = 'fishhook.fisheyeBaseUrl';
  const SHOW_DESC_PANEL_FAB_KEY = 'fishhook.showDescriptionPanelFab';
  const AUTO_LOAD_OBJECTIVES_KEY = 'fishhook.autoLoadObjectives';
  // Off by default: everything behind this flag is still being tried out.
  const EXPERIMENTAL_FEATURES_KEY = 'fishhook.experimentalFeatures';
  // On by default: a Fisheye whose Application Link works keeps its own anchors
  // (the rewrite only touches links that point away from the configured Jira),
  // so turning this on for everyone costs nothing there.
  const LINK_ISSUE_KEYS_KEY = 'fishhook.linkIssueKeys';
  // The Objectives markup can land after document_idle on slower reviews, so the
  // auto load keeps looking for a while instead of giving up on the first miss.
  const AUTO_LOAD_RETRY_MS = 500;
  const AUTO_LOAD_MAX_ATTEMPTS = 40;
  const DESC_FAB_ID = 'fishhook-desc-fab';
  const DESC_FAB_CLASS = 'fishhook-desc-fab';
  const DESC_FAB_ICON = '📖';
  const LANGUAGE_STORAGE_KEY = 'fishhook.language';
  const FONT_SIZE = window.FishHookFontSize;
  const LOG = '[fishhook][fisheye]';
  let activeLanguage = 'en';
  let descPanelFabEnabled = false;
  let objectivesMissingLogged = false;
  let objectivesBodyEl = null;
  let objectivesOriginalHtml = '';
  let objectivesInjected = false;
  let objectivesWatchStarted = false;
  let objectivesObserver = null;
  let objectivesRetryTimer = null;
  let objectivesInjectTimer = null;
  let objectivesAutoLoadEnabled = false;
  let experimentalEnabled = false;
  let autoLoadStarted = false;
  let autoLoadDone = false;
  let autoLoadRetryTimer = null;
  // Set while the login toast is up: the user is logging in on another tab, and
  // coming back here should retry rather than make them click again.
  let loginRetryPending = false;
  let loginRetryBound = false;
  let loginRetryRunning = false;

  const messages = {
    ko: {
      loadAriaLabel: 'Jira 내용 불러오기',
      loadTitle: 'Jira 내용을 Objectives에 표시',
      fallbackText: '내용 불러오기',
      loading: 'Jira 내용을 불러오는 중입니다.',
      restore: '원본 보기',
      openJira: 'Jira로 이동',
      fixVersions: 'Fix versions',
      affectsVersions: 'Affects versions',
      tsIssue: 'TS issue',
      jiraUrlRequired: 'Jira 경로가 설정되어 있지 않습니다. 환경설정에서 Jira 경로를 먼저 입력해 주세요.',
      loginRequired: 'Jira에 로그인되어 있지 않습니다. Jira에 먼저 로그인한 뒤 다시 시도해 주세요.',
      loginRequiredReturn:
        'Jira에 로그인되어 있지 않습니다. 로그인한 뒤 이 탭으로 돌아오면 자동으로 다시 불러옵니다.',
      loginRequiredAction: 'Jira 로그인 열기',
      jiraUnreachable:
        'Jira({host})에 연결하지 못했습니다. 환경설정의 Jira 경로와 VPN·네트워크 연결을 확인해 주세요.',
      issueNotFound: '{key} 이슈를 Jira에서 찾을 수 없거나 볼 권한이 없습니다.',
      toastCloseAria: '알림 닫기',
      issueKeyNotFound: 'Fisheye 화면에서 Jira 이슈 키를 찾지 못했습니다.',
      targetNotFound: 'Objectives 영역을 찾지 못했습니다.',
      loadFailed: 'Jira 내용을 불러오지 못했습니다.',
      panelTitleLoading: '제목 불러오는 중…',
      panelBodyLabel: 'Description 본문',
      panelSourceLoading: '불러오는 중…',
      panelSourceDefault: 'Jira 이슈 Description',
      panelSourceFailed: '가져오기 실패 — Jira 로그인 확인',
      panelLoading: 'Jira에서 Description을 불러오는 중…',
      panelLoadingHint: '잠시만 기다려 주세요 (최대 20초)',
      panelEmptyIntro: 'Description 본문을 가져오지 못했어요.',
      panelEmptyLoginPrefix: 'Chrome에서 Jira ',
      panelEmptyLoginSuffix: '에 로그인돼 있는지 확인해 주세요.',
      panelEmptyBrowseHint: 'Jira 이슈 페이지에서 Description이 보이는지도 확인해 보세요.',
      panelCloseTitle: '닫기',
      panelCloseAria: '닫기',
      panelResizeTitle: '왼쪽 위 모서리를 드래그해 크기 조절',
      panelResizeAria: '패널 크기 조절',
      panelDialogAria: 'Jira Description 미리보기',
      attachmentsTitle: '첨부파일',
      attachmentOpenInTab: '새 탭에서 열기',
      attachmentOpenFailed: '첨부파일을 열지 못했습니다.',
      codeCopyAria: '코드 블록 복사',
      codeCopied: '복사됨',
      codeCopyFailed: '복사 실패',
      hovercardLoading: '불러오는 중…',
      hovercardAssignee: '담당자',
      hovercardUnassigned: '담당자 없음',
      hovercardLoginRequired: 'Jira에 로그인하면 내용이 보입니다.',
      hovercardNotFound: '이슈가 없거나 볼 권한이 없습니다.',
      hovercardUnreachable: 'Jira에 연결하지 못했습니다.',
      hovercardJiraUrlRequired: '환경설정에 Jira 경로가 없습니다.',
      hovercardFailed: '이슈 정보를 불러오지 못했습니다.',
    },
    en: {
      loadAriaLabel: 'Load Jira content',
      loadTitle: 'Show Jira content in Objectives',
      fallbackText: 'Load content',
      loading: 'Loading Jira content.',
      restore: 'View original',
      openJira: 'Go to Jira',
      fixVersions: 'Fix versions',
      affectsVersions: 'Affects versions',
      tsIssue: 'TS issue',
      jiraUrlRequired: 'The Jira URL is not set. Add the Jira URL in settings first.',
      loginRequired: 'You are not logged in to Jira. Log in to Jira first, then try again.',
      loginRequiredReturn:
        'You are not logged in to Jira. Log in, then come back to this tab — it reloads by itself.',
      loginRequiredAction: 'Open Jira login',
      jiraUnreachable:
        'Could not reach Jira ({host}). Check the Jira URL in settings and your VPN/network connection.',
      issueNotFound: 'Jira has no issue {key}, or your account cannot see it.',
      toastCloseAria: 'Dismiss notification',
      issueKeyNotFound: 'Could not find a Jira issue key on this Fisheye page.',
      targetNotFound: 'Could not find the Objectives area.',
      loadFailed: 'Could not load Jira content.',
      panelTitleLoading: 'Loading title…',
      panelBodyLabel: 'Description body',
      panelSourceLoading: 'Loading…',
      panelSourceDefault: 'Jira issue Description',
      panelSourceFailed: 'Fetch failed — check Jira login',
      panelLoading: 'Loading Description from Jira…',
      panelLoadingHint: 'Please wait (up to 20 seconds)',
      panelEmptyIntro: 'Could not load the Description body.',
      panelEmptyLoginPrefix: 'Make sure you are logged in to Jira at ',
      panelEmptyLoginSuffix: '.',
      panelEmptyBrowseHint: 'Also check that Description is visible on the Jira issue page.',
      panelCloseTitle: 'Close',
      panelCloseAria: 'Close',
      panelResizeTitle: 'Drag the top-left corner to resize',
      panelResizeAria: 'Resize panel',
      panelDialogAria: 'Jira Description preview',
      attachmentsTitle: 'Attachments',
      attachmentOpenInTab: 'Open in a new tab',
      attachmentOpenFailed: 'Could not open the attachment.',
      codeCopyAria: 'Copy code block',
      codeCopied: 'Copied',
      codeCopyFailed: 'Copy failed',
      hovercardLoading: 'Loading…',
      hovercardAssignee: 'Assignee',
      hovercardUnassigned: 'Unassigned',
      hovercardLoginRequired: 'Log in to Jira to see this issue.',
      hovercardNotFound: 'No such issue, or your account cannot see it.',
      hovercardUnreachable: 'Could not reach Jira.',
      hovercardJiraUrlRequired: 'The Jira URL is not set in settings.',
      hovercardFailed: 'Could not load the issue.',
    },
  };

  // Two letters before the dash, digits of any length after it. The looser
  // `[A-Z][A-Z0-9]+` shape also matched UTF-8, SHA-256 and ISO-8601, which turn
  // up in review titles. Same rule as `content/issue-link.js`.
  const ISSUE_KEY_TOKEN_RE = /\b([A-Z]{2}-\d+)\b/gi;
  // Strips the leading key off a title for display. Wider than the rule above on
  // purpose: the review key has to come off too, while `UTF-8` must survive.
  const TITLE_KEY_STRIP_RE = /\b(?:[A-Z]{2}-\d+|RGS-\d+)\b/gi;

  function resolveBrowserLanguage() {
    const candidates = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || 'en'];
    for (const candidate of candidates) {
      const code = String(candidate || '')
        .trim()
        .toLowerCase()
        .split('-')[0];
      if (code === 'ko' || code === 'en') return code;
    }
    return 'en';
  }

  function resolveStoredLanguage(raw) {
    if (raw === 'ko' || raw === 'en') return raw;
    return resolveBrowserLanguage();
  }

  async function refreshActiveLanguage() {
    try {
      const data = await chrome.storage.sync.get(LANGUAGE_STORAGE_KEY);
      activeLanguage = resolveStoredLanguage(data[LANGUAGE_STORAGE_KEY]);
    } catch (_) {
      activeLanguage = resolveBrowserLanguage();
    }
  }

  function t(key) {
    return messages[activeLanguage]?.[key] || messages.en[key] || key;
  }

  function refreshObjectivesButtonLabels() {
    document.querySelectorAll(`.${BUTTON_CLASS}`).forEach((button) => {
      button.setAttribute('aria-label', t('loadAriaLabel'));
      button.title = t('loadTitle');
      if (button.classList.contains(FALLBACK_CLASS)) {
        button.textContent = t('fallbackText');
      }
    });
  }

  function getExtensionUrl(path) {
    try {
      if (chrome?.runtime?.getURL) return chrome.runtime.getURL(path);
    } catch (_) {}
    return path;
  }

  function normalizeBaseUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const url = new URL(withScheme);
      if (!url.hostname || !/^https?:$/.test(url.protocol)) return null;
      url.hash = '';
      url.search = '';
      url.pathname = '';
      return url.toString().replace(/\/$/, '');
    } catch (_) {
      return null;
    }
  }

  function isCurrentFisheyePage(fisheyeBaseUrl) {
    const normalized = normalizeBaseUrl(fisheyeBaseUrl);
    if (!normalized) return false;
    try {
      return window.location.origin === new URL(normalized).origin;
    } catch (_) {
      return false;
    }
  }

  async function getConfiguredFisheyeBaseUrl() {
    try {
      const data = await chrome.storage.sync.get(FISHEYE_URL_STORAGE_KEY);
      return data[FISHEYE_URL_STORAGE_KEY] || '';
    } catch (error) {
      console.warn(LOG, 'Failed to read Fisheye settings.', error);
      return '';
    }
  }

  async function getConfiguredJiraBaseUrl() {
    try {
      const data = await chrome.storage.sync.get('fishhook.jiraBaseUrl');
      return normalizeBaseUrl(data['fishhook.jiraBaseUrl']);
    } catch (error) {
      console.warn(LOG, 'Failed to read Jira settings.', error);
      return null;
    }
  }

  async function getShowDescPanelFab() {
    try {
      const data = await chrome.storage.sync.get(SHOW_DESC_PANEL_FAB_KEY);
      return data[SHOW_DESC_PANEL_FAB_KEY] === true;
    } catch (error) {
      console.warn(LOG, 'Failed to read Description panel FAB setting.', error);
      return false;
    }
  }

  async function getLinkIssueKeys() {
    try {
      const data = await chrome.storage.sync.get(LINK_ISSUE_KEYS_KEY);
      return data[LINK_ISSUE_KEYS_KEY] !== false;
    } catch (error) {
      console.warn(LOG, 'Failed to read issue key link setting.', error);
      return true;
    }
  }

  async function getExperimentalFeatures() {
    try {
      const data = await chrome.storage.sync.get(EXPERIMENTAL_FEATURES_KEY);
      return data[EXPERIMENTAL_FEATURES_KEY] === true;
    } catch (error) {
      console.warn(LOG, 'Failed to read experimental features setting.', error);
      return false;
    }
  }

  async function getAutoLoadObjectives() {
    try {
      const data = await chrome.storage.sync.get(AUTO_LOAD_OBJECTIVES_KEY);
      return data[AUTO_LOAD_OBJECTIVES_KEY] === true;
    } catch (error) {
      console.warn(LOG, 'Failed to read Objectives auto load setting.', error);
      return false;
    }
  }

  function removeObjectivesButtons() {
    document.querySelectorAll(`.${BUTTON_CLASS}`).forEach((button) => button.remove());
  }

  // With auto rendering on, the Jira content is already there, so the load
  // button has nothing left to do — it only comes back once `원본 보기` puts the
  // original Objectives back.
  function shouldShowObjectivesButton() {
    return !(objectivesAutoLoadEnabled && objectivesInjected);
  }

  function syncObjectivesButtonVisibility() {
    if (shouldShowObjectivesButton()) {
      injectObjectivesButton();
    } else {
      removeObjectivesButtons();
    }
  }

  function stopObjectivesWatch() {
    removeObjectivesButtons();
    objectivesMissingLogged = false;
    if (objectivesObserver) {
      objectivesObserver.disconnect();
      objectivesObserver = null;
    }
    if (objectivesRetryTimer) {
      window.clearInterval(objectivesRetryTimer);
      objectivesRetryTimer = null;
    }
    if (objectivesInjectTimer) {
      window.clearTimeout(objectivesInjectTimer);
      objectivesInjectTimer = null;
    }
    objectivesWatchStarted = false;
  }

  function logObjectivesMissing() {
    if (objectivesMissingLogged) return;
    objectivesMissingLogged = true;
    console.info(
      LOG,
      'Configured Fisheye page matched, but the Objectives heading/area was not found.',
      {
        url: window.location.href,
        headingSelector: OBJECTIVES_HEADING_SELECTOR,
        objectivesSelector: '#objectives-markup',
      }
    );
  }

  function isObjectivesHeading(heading) {
    const text = (heading.textContent || '').replace(/\s+/g, ' ').trim();
    if (/^objectives\b/i.test(text)) return true;

    const root = heading.parentElement;
    if (!root) return false;
    return Boolean(
      root.querySelector('#objectives-markup') ||
        root.querySelector('.overview-content > #objectives-markup')
    );
  }

  function findObjectivesHeading() {
    const headings = document.querySelectorAll(OBJECTIVES_HEADING_SELECTOR);
    let objectivesFallback = null;
    let anyFallback = null;

    for (const heading of headings) {
      const editLink = heading.querySelector(OBJECTIVES_EDIT_SELECTOR);
      const match = { heading, editLink: editLink || null };

      if (editLink) {
        if (!objectivesFallback && isObjectivesHeading(heading)) return match;
        if (!anyFallback) anyFallback = match;
      }

      if (isObjectivesHeading(heading) && !objectivesFallback) {
        objectivesFallback = match;
      }
    }

    if (objectivesFallback || anyFallback) {
      return objectivesFallback || anyFallback;
    }

    const markup = findObjectivesMarkup();
    if (!markup) return null;

    let root = markup.parentElement;
    while (root) {
      const heading = root.querySelector?.(OBJECTIVES_HEADING_SELECTOR);
      if (heading) {
        return {
          heading,
          editLink: heading.querySelector(OBJECTIVES_EDIT_SELECTOR) || null,
        };
      }
      root = root.parentElement;
    }

    return null;
  }

  function findObjectivesMarkup() {
    return (
      document.querySelector('.overview-content > #objectives-markup') ||
      document.querySelector('#overview-content > #objectives-markup')
    );
  }

  function normalizeIssueKey(key) {
    return String(key || '').trim().toUpperCase();
  }

  function isFisheyeReviewKey(key) {
    return /^(?:RGS|CR)-\d+$/i.test(normalizeIssueKey(key));
  }

  // The rule lives in `content/issue-link.js`, which loads first and is the one
  // place that decides what an issue key looks like.
  function pickIssueKeyAtStart(raw) {
    return window.FishHookIssueLink?.pickIssueKeyAtStart(raw) || null;
  }

  function pickJiraIssueKeyFromText(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;

    ISSUE_KEY_TOKEN_RE.lastIndex = 0;
    const keys = [];
    let match;
    while ((match = ISSUE_KEY_TOKEN_RE.exec(text)) !== null) {
      const key = normalizeIssueKey(match[1]);
      if (!isFisheyeReviewKey(key)) keys.push(key);
    }
    return keys.find((key) => /^GS-\d+$/.test(key)) || keys[0] || null;
  }

  function parseIssueKeyFromBrowseHref(href) {
    const match = String(href || '').match(/\/browse\/([A-Z]{2}-\d+)(?:[/?#]|$)/i);
    if (!match) return null;
    const key = normalizeIssueKey(match[1]);
    return isFisheyeReviewKey(key) ? null : key;
  }

  function parseIssueKeyFromQueryHref(href) {
    try {
      const url = new URL(String(href || ''), window.location.href);
      const key = url.searchParams.get('key');
      if (!key) return null;
      const normalized = normalizeIssueKey(key);
      return /^[A-Z]{2}-\d+$/.test(normalized) && !isFisheyeReviewKey(normalized)
        ? normalized
        : null;
    } catch (_) {
      return null;
    }
  }

  function extractIssueKeyFromTitleContentLink() {
    const roots = document.querySelectorAll('.title-content, #title-content, [class*="title-content"]');
    for (const root of roots) {
      for (const link of root.querySelectorAll('a[href]')) {
        const href = link.getAttribute('href') || link.href;
        const fromBrowse = parseIssueKeyFromBrowseHref(href);
        if (fromBrowse) return fromBrowse;
        const fromText = pickIssueKeyAtStart(link.textContent);
        if (fromText) return fromText;
        const fromQuery = parseIssueKeyFromQueryHref(href);
        if (fromQuery) return fromQuery;
      }
      const fromRoot = pickIssueKeyAtStart(root.textContent);
      if (fromRoot) return fromRoot;
    }
    return null;
  }

  function stripIssueKeyFromTitleText(raw, issueKey) {
    let text = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!text) return '';

    const key = normalizeIssueKey(issueKey);
    if (key) {
      text = text.replace(new RegExp(`^[«"'\\s]*${key}[»"'\\s]*`, 'i'), '');
      text = text.replace(new RegExp(`^[\\s\\-–—:·|]+`), '');
    }

    TITLE_KEY_STRIP_RE.lastIndex = 0;
    text = text.replace(TITLE_KEY_STRIP_RE, '');
    text = text.replace(/^[«»"'""\s\-–—:·|]+/, '').trim();
    return text;
  }

  function extractIssueTitleFromPage(issueKey) {
    const titleRoots = document.querySelectorAll(
      '.title-content, #title-content, [class*="title-content"]'
    );
    for (const root of titleRoots) {
      for (const link of root.querySelectorAll('a[href]')) {
        const href = link.getAttribute('href') || link.href;
        const fromBrowse = parseIssueKeyFromBrowseHref(href);
        const fromQuery = parseIssueKeyFromQueryHref(href);
        const matchesKey =
          !issueKey ||
          fromBrowse === normalizeIssueKey(issueKey) ||
          fromQuery === normalizeIssueKey(issueKey);
        if (!matchesKey && issueKey) continue;
        const title = stripIssueKeyFromTitleText(link.textContent, issueKey);
        if (title) return title;
      }

      const title = stripIssueKeyFromTitleText(root.textContent, issueKey);
      if (title) return title;
    }

    const candidates = document.querySelectorAll(
      'h1, #overview h1, #overview .module-title, .review-title, #review-title, [class*="review-title"], .module-title'
    );
    for (const candidate of candidates) {
      const title = stripIssueKeyFromTitleText(candidate.textContent, issueKey);
      if (title) return title;
    }

    return stripIssueKeyFromTitleText(document.title, issueKey);
  }

  function extractIssueKeyFromTitle() {
    const fromTitleLink = extractIssueKeyFromTitleContentLink();
    if (fromTitleLink) return fromTitleLink;

    const candidates = [
      ...document.querySelectorAll(
        'h1, #overview h1, #overview .module-title, .review-title, #review-title, [class*="review-title"], .module-title'
      ),
    ];
    for (const candidate of candidates) {
      const key = pickIssueKeyAtStart(candidate.textContent);
      if (key) return key;
    }
    // `document.title` is not the review title element, so a key anywhere in it
    // is better than none.
    return pickIssueKeyAtStart(document.title) || pickJiraIssueKeyFromText(document.title);
  }

  // The Objectives body as the review author wrote it. Once Jira content is
  // injected the live node holds Jira's own links, so read the saved original.
  function getOriginalObjectivesRoot() {
    if (objectivesInjected) {
      const template = document.createElement('template');
      template.innerHTML = objectivesOriginalHtml;
      return template.content;
    }
    return findObjectivesMarkup();
  }

  // A review without a key in its title often links the Jira issue in its body.
  // Only links to the configured Jira count: a TS Jira or any other host would
  // send the fetch to the wrong server.
  function extractIssueKeyFromObjectives(jiraBaseUrl) {
    const issueKeyApi = window.FishHookIssueKey;
    if (!jiraBaseUrl || !issueKeyApi) return null;
    const root = getOriginalObjectivesRoot();
    if (!root) return null;

    const urls = [];
    for (const link of root.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href') || '';
      try {
        urls.push(new URL(href, window.location.href).href);
      } catch (_) {}
    }
    urls.push(...issueKeyApi.findUrlsInText(root.textContent));
    return issueKeyApi.pickJiraIssueKeyFromUrls(urls, jiraBaseUrl) || null;
  }

  function extractIssueKeyFromPage(jiraBaseUrl) {
    return extractIssueKeyFromTitle() || extractIssueKeyFromObjectives(jiraBaseUrl);
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hideToast(toast) {
    window.clearTimeout(toast._hideTimer);
    toast._hideTimer = null;
    toast.classList.remove('fishhook-toast--visible');
  }

  // The login toast never auto-hides, so anything that resolves the error has to
  // clear it — the auto load retries after the user logs in, and leaving the
  // toast there would show the content and the complaint at the same time.
  function dismissToast() {
    loginRetryPending = false;
    const toast = document.getElementById('fishhook-toast');
    if (toast) hideToast(toast);
  }

  // Jira's login page can only send the browser back to Jira, never to Fisheye,
  // so the login link leaves the user on the issue in another tab. This picks
  // them up when they switch back: the cookie is set by then, so the fetch just
  // has to run again — no page reload needed.
  function armLoginRetry() {
    loginRetryPending = true;
    if (loginRetryBound) return;
    loginRetryBound = true;
    document.addEventListener('visibilitychange', retryAfterLogin);
    window.addEventListener('focus', retryAfterLogin);
  }

  async function retryAfterLogin() {
    if (!loginRetryPending || loginRetryRunning) return;
    if (document.visibilityState !== 'visible') return;
    // The user restored the original body or loaded it another way in the
    // meantime — nothing left to retry.
    if (objectivesInjected) {
      loginRetryPending = false;
      return;
    }

    loginRetryRunning = true;
    try {
      // A failure re-arms this through showFetchError, so a user who has not
      // logged in yet simply gets the same toast back.
      loginRetryPending = false;
      await loadJiraIntoObjectives({ auto: true });
    } catch (error) {
      console.warn(LOG, 'Retry after login failed.', error);
    } finally {
      loginRetryRunning = false;
    }
  }

  // `options` turns the plain notification into an action toast:
  // `{ actionUrl, actionLabel, closeLabel }` adds a link and a close button, and
  // such a toast never auto-hides — five seconds is not enough to notice it and
  // click the link before it disappears.
  function showToast(message, kind = 'error', options = {}) {
    let toast = document.getElementById('fishhook-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'fishhook-toast';
      toast.className = 'fishhook-toast';
      document.body.appendChild(toast);
    }
    toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    toast.dataset.kind = kind;
    // The element is reused across toasts, so the previous action must go.
    toast.textContent = '';

    const text = document.createElement('span');
    text.className = 'fishhook-toast__text';
    text.textContent = message;
    toast.appendChild(text);

    const hasAction = Boolean(options.actionUrl && options.actionLabel);
    if (hasAction) {
      const link = document.createElement('a');
      link.className = 'fishhook-toast__action';
      link.href = options.actionUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = options.actionLabel;
      toast.appendChild(link);

      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'fishhook-toast__close';
      close.textContent = '\u00d7';
      close.setAttribute('aria-label', options.closeLabel || '');
      // Closing the toast is the user calling it off, so the pending retry goes
      // with it — not just the box.
      close.addEventListener('click', dismissToast);
      toast.appendChild(close);
    }

    toast.classList.toggle('fishhook-toast--action', hasAction);
    toast.classList.add('fishhook-toast--visible');

    window.clearTimeout(toast._hideTimer);
    toast._hideTimer = hasAction
      ? null
      : window.setTimeout(() => hideToast(toast), kind === 'error' ? 5200 : 3200);
  }

  function restoreObjectivesBody() {
    if (!objectivesBodyEl || !objectivesInjected) return;
    objectivesBodyEl.innerHTML = objectivesOriginalHtml;
    objectivesBodyEl.classList.remove('fishhook-objectives-host');
    objectivesBodyEl = null;
    objectivesOriginalHtml = '';
    objectivesInjected = false;
    syncObjectivesButtonVisibility();
  }

  function getIssueMetaLabels() {
    return {
      fixVersions: t('fixVersions'),
      affectsVersions: t('affectsVersions'),
      tsIssues: t('tsIssue'),
    };
  }

  function buildOverviewBanner(issueKey, issueUrl, data = {}) {
    // The issue key itself is the Jira link — no separate "go to Jira" button.
    const keySegment = issueUrl
      ? `<a class="fishhook-objectives-banner__text fishhook-objectives-banner__link" href="${escapeHtml(issueUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(t('openJira'))}">${escapeHtml(issueKey)}</a>`
      : `<span class="fishhook-objectives-banner__text">${escapeHtml(issueKey)}</span>`;
    const separator = `<span class="fishhook-objectives-banner__sep" aria-hidden="true">·</span>`;
    // While loading there are no fields yet, so the "-" placeholders would lie.
    const fields = data.loading
      ? []
      : window.FishHookIssueMeta?.buildSegments(data, getIssueMetaLabels()) || [];
    const segments = [
      keySegment,
      ...fields,
      `<button type="button" class="fishhook-objectives-restore">${escapeHtml(t('restore'))}</button>`,
    ].filter(Boolean);
    return (
      `<div class="fishhook-objectives-banner" role="status">` +
      segments.join(separator) +
      `</div>`
    );
  }

  function hydrateInjectedMedia(root) {
    if (!root) return;
    window.FishHookMediaLoader?.hydrate(root)?.catch((error) => {
      console.warn(LOG, 'Failed to hydrate Jira media.', error);
    });
    window.FishHookImageLightbox?.attach(root, { closeAria: t('panelCloseAria') });
    window.FishHookAttachmentList?.attach(root, getAttachmentLabels());
  }

  function getAttachmentLabels() {
    return {
      attachmentsTitle: t('attachmentsTitle'),
      attachmentOpenInTab: t('attachmentOpenInTab'),
      onError: () => showToast(t('attachmentOpenFailed'), 'error'),
    };
  }

  function getCodeCopyLabels() {
    return {
      codeCopyAria: t('codeCopyAria'),
      codeCopied: t('codeCopied'),
      codeCopyFailed: t('codeCopyFailed'),
    };
  }

  function renderJiraBody(data) {
    if (data.loading) {
      return `<p class="wiki-p fishhook-objectives-loading">${escapeHtml(data.text || t('loading'))}</p>`;
    }

    const html = String(data.html || '').trim();
    const text = String(data.text || '').trim();
    let bodyHtml = '';
    if (html) {
      bodyHtml = window.FishHookDescriptionRenderer?.render
        ? window.FishHookDescriptionRenderer.render(html)
        : html;
    } else if (text) {
      bodyHtml = `<div class="wiki-content fishhook-objectives-fallback"><p class="wiki-p">${escapeHtml(text).replace(/\n/g, '<br>')}</p></div>`;
    } else {
      bodyHtml = `<p class="wiki-p">${escapeHtml(t('loadFailed'))}</p>`;
    }

    const attachmentsHtml = window.FishHookAttachmentList?.build
      ? window.FishHookAttachmentList.build(data.attachments, getAttachmentLabels())
      : '';

    return `<div class="fishhook-objectives-body fishhook-objectives-body--adf">${bodyHtml}${attachmentsHtml}</div>`;
  }

  function showObjectivesContent(data, issueKey, issueUrl) {
    const host = objectivesBodyEl || findObjectivesMarkup();
    if (!host) {
      logObjectivesMissing();
      showToast(t('targetNotFound'), 'error');
      return false;
    }

    if (!objectivesInjected) {
      objectivesBodyEl = host;
      objectivesOriginalHtml = host.innerHTML;
      objectivesInjected = true;
    }

    host.classList.add('fishhook-objectives-host');
    host.innerHTML =
      buildOverviewBanner(issueKey, issueUrl || data.issueUrl, data) +
      `<div class="fishhook-objectives-inject markup">${renderJiraBody(data)}</div>`;

    host.querySelector('.fishhook-objectives-restore')?.addEventListener('click', restoreObjectivesBody);
    window.FishHookCodeCopy?.decorate(host, getCodeCopyLabels());
    hydrateInjectedMedia(host);
    syncObjectivesButtonVisibility();
    return true;
  }

  async function fetchJiraContent(issueKey, options = {}) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          {
            type: 'FISHHOOK_FETCH_JIRA_CONTENT',
            issueKey,
            includeVideo: options.includeVideo !== false,
          },
          (response) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(response || { ok: false, error: 'NO_RESPONSE' });
        });
      } catch (error) {
        resolve({ ok: false, error: String(error) });
      }
    });
  }

  function showFetchError(result, jiraBaseUrl) {
    if (result.error === 'JIRA_URL_NOT_CONFIGURED') {
      showToast(t('jiraUrlRequired'), 'error');
      return;
    }
    // The login branch must not depend on toast-action.js being loaded: if it
    // ever goes missing the user still gets the login message, just without the
    // link. Guarding the whole branch on the module dropped this case all the
    // way down to the generic "could not load" toast.
    if (result.error === 'JIRA_LOGIN_REQUIRED' || result.error === 'JIRA_PERMISSION_REQUIRED') {
      // Experimental: the link out to Jira and the retry-on-return that goes with
      // it. With the flag off this stays the plain message it has always been.
      const loginUrl = experimentalEnabled
        ? window.FishHookToastAction?.resolveLoginUrl(result, jiraBaseUrl)
        : null;
      if (loginUrl) armLoginRetry();
      showToast(
        // With a link the user leaves for another tab, so the message says what
        // happens when they come back instead of "try again".
        loginUrl ? t('loginRequiredReturn') : t('loginRequired'),
        'error',
        loginUrl
          ? {
              actionUrl: loginUrl,
              actionLabel: t('loginRequiredAction'),
              closeLabel: t('toastCloseAria'),
            }
          : {}
      );
      return;
    }
    if (result.error === 'JIRA_ISSUE_NOT_FOUND') {
      showToast(t('issueNotFound').replace('{key}', result.issueKey || ''), 'error');
      return;
    }
    if (result.error === 'JIRA_UNREACHABLE') {
      const host = jiraHostOf(result.issueUrl) || jiraHostOf(jiraBaseUrl) || 'Jira';
      showToast(t('jiraUnreachable').replace('{host}', host), 'error');
      return;
    }
    showToast(t('loadFailed'), 'error');
  }

  function jiraHostOf(url) {
    try {
      return new URL(String(url || '')).host;
    } catch (_) {
      return '';
    }
  }

  function getDescPanelLabels() {
    return {
      titleLoading: t('panelTitleLoading'),
      bodyLabel: t('panelBodyLabel'),
      sourceLoading: t('panelSourceLoading'),
      sourceDefault: t('panelSourceDefault'),
      sourceFailed: t('panelSourceFailed'),
      loading: t('panelLoading'),
      loadingHint: t('panelLoadingHint'),
      emptyIntro: t('panelEmptyIntro'),
      emptyLoginPrefix: t('panelEmptyLoginPrefix'),
      emptyLoginSuffix: t('panelEmptyLoginSuffix'),
      emptyBrowseHint: t('panelEmptyBrowseHint'),
      closeTitle: t('panelCloseTitle'),
      closeAria: t('panelCloseAria'),
      resizeTitle: t('panelResizeTitle'),
      resizeAria: t('panelResizeAria'),
      dialogAria: t('panelDialogAria'),
      openJira: t('openJira'),
      ...getIssueMetaLabels(),
      ...getAttachmentLabels(),
      ...getCodeCopyLabels(),
    };
  }

  function hideDescriptionPanel() {
    window.FishHookDescPanel?.hide();
  }

  async function openDescriptionPanelPreview() {
    await refreshActiveLanguage();

    const jiraBaseUrl = await getConfiguredJiraBaseUrl();
    if (!jiraBaseUrl) {
      return { ok: false, error: 'JIRA_URL_NOT_CONFIGURED' };
    }

    const issueKey = extractIssueKeyFromPage(jiraBaseUrl);
    if (!issueKey) {
      return { ok: false, error: 'ISSUE_KEY_NOT_FOUND' };
    }

    const issueUrl = `${jiraBaseUrl}/browse/${encodeURIComponent(issueKey)}`;
    let jiraHost = 'Jira';
    try {
      jiraHost = new URL(jiraBaseUrl).host;
    } catch (_) {}

    const issueTitle = extractIssueTitleFromPage(issueKey);
    const labels = getDescPanelLabels();
    window.FishHookDescPanel?.show({
      issueKey,
      issueTitle,
      issueUrl,
      loading: true,
      labels,
      jiraHost,
    });

    const data = await fetchJiraContent(issueKey, { includeVideo: false });
    if (data.ok) dismissToast();
    const payload = data.ok ? data : { ok: false, html: '', text: '', error: data.error };
    window.FishHookDescPanel?.updateAfterFetch(
      data,
      payload,
      labels,
      jiraHost,
      data.issueUrl || issueUrl
    );

    const hasContent =
      data.ok &&
      ((data.html && String(data.html).trim()) || (data.text && String(data.text).trim()));

    return {
      ok: true,
      action: 'opened',
      issueKey,
      hasContent: Boolean(hasContent),
      fetchError: data.ok ? null : data.error,
    };
  }

  async function toggleDescriptionPreview() {
    if (window.FishHookDescPanel?.isVisible()) {
      hideDescriptionPanel();
      return { ok: true, action: 'closed' };
    }
    return openDescriptionPanelPreview();
  }

  function removeDescFab() {
    document.getElementById(DESC_FAB_ID)?.remove();
  }

  function injectDescFab() {
    if (!descPanelFabEnabled) return;
    if (document.getElementById(DESC_FAB_ID)) return;
    if (!document.body) return;

    const fab = document.createElement('button');
    fab.id = DESC_FAB_ID;
    fab.type = 'button';
    fab.className = DESC_FAB_CLASS;
    fab.textContent = DESC_FAB_ICON;
    fab.setAttribute('aria-label', t('panelDialogAria'));
    fab.title = t('panelDialogAria');
    fab.addEventListener('click', () => {
      toggleDescriptionPreview().catch((error) => {
        console.warn(LOG, 'Description preview toggle failed.', error);
      });
    });
    document.body.appendChild(fab);
  }

  function syncDescFab(fisheyeBaseUrl) {
    if (!isPageEligible(fisheyeBaseUrl) || !descPanelFabEnabled) {
      removeDescFab();
      return;
    }
    injectDescFab();
  }

  async function loadJiraIntoObjectives(options = {}) {
    // The auto load runs on every eligible page, so a missing setup is logged
    // instead of raising the same toast on each review the user opens.
    const quiet = options.auto === true;
    await refreshActiveLanguage();
    hideDescriptionPanel();

    const jiraBaseUrl = await getConfiguredJiraBaseUrl();
    if (!jiraBaseUrl) {
      if (quiet) {
        console.info(LOG, 'Auto load skipped: Jira URL is not configured.');
        return;
      }
      showToast(t('jiraUrlRequired'), 'error');
      return;
    }

    const issueKey = extractIssueKeyFromPage(jiraBaseUrl);
    if (!issueKey) {
      if (quiet) {
        console.info(LOG, 'Auto load skipped: no Jira issue key on this page.');
        return;
      }
      showToast(t('issueKeyNotFound'), 'error');
      return;
    }

    const issueUrl = `${jiraBaseUrl}/browse/${encodeURIComponent(issueKey)}`;
    restoreObjectivesBody();
    showObjectivesContent({ loading: true, text: t('loading') }, issueKey, issueUrl);

    const result = await fetchJiraContent(issueKey);
    if (!result.ok) {
      restoreObjectivesBody();
      showFetchError(result, jiraBaseUrl);
      return;
    }
    dismissToast();
    showObjectivesContent(result, issueKey, result.issueUrl || issueUrl);
  }

  function stopObjectivesAutoLoad() {
    if (autoLoadRetryTimer) {
      window.clearInterval(autoLoadRetryTimer);
      autoLoadRetryTimer = null;
    }
    autoLoadStarted = false;
  }

  // Resolves true once there is nothing left to wait for: the content was
  // injected, or the user already loaded it by hand.
  async function autoLoadObjectivesOnce() {
    if (autoLoadDone || objectivesInjected) return true;
    if (!findObjectivesMarkup()) return false;
    autoLoadDone = true;
    await loadJiraIntoObjectives({ auto: true });
    return true;
  }

  function startObjectivesAutoLoad() {
    if (!objectivesAutoLoadEnabled || autoLoadDone || autoLoadStarted) return;
    autoLoadStarted = true;

    let attempts = 0;
    autoLoadObjectivesOnce().then((done) => {
      if (done || !objectivesAutoLoadEnabled) {
        stopObjectivesAutoLoad();
        return;
      }
      autoLoadRetryTimer = window.setInterval(() => {
        if (!objectivesAutoLoadEnabled) {
          stopObjectivesAutoLoad();
          return;
        }
        attempts += 1;
        autoLoadObjectivesOnce().then((finished) => {
          if (finished || attempts >= AUTO_LOAD_MAX_ATTEMPTS) {
            stopObjectivesAutoLoad();
          }
        });
      }, AUTO_LOAD_RETRY_MS);
    });
  }

  function setButtonBusy(button, busy) {
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
    button.disabled = busy;
  }

  function renderFallbackText(button) {
    button.classList.add(FALLBACK_CLASS);
    button.textContent = t('fallbackText');
  }

  function renderIcon(button) {
    const iconUrl = getExtensionUrl('icons/icon512.png');
    const probe = new Image();

    probe.onload = () => {
      if (!button.isConnected || button.classList.contains(FALLBACK_CLASS)) return;
      const icon = document.createElement('span');
      icon.className = ICON_CLASS;
      icon.setAttribute('aria-hidden', 'true');
      icon.style.maskImage = `url("${iconUrl}")`;
      icon.style.webkitMaskImage = `url("${iconUrl}")`;
      button.textContent = '';
      button.appendChild(icon);
    };

    probe.onerror = () => {
      if (!button.isConnected) return;
      renderFallbackText(button);
    };

    probe.src = iconUrl;
  }

  function createObjectivesButton() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = BUTTON_CLASS;
    button.setAttribute('aria-label', t('loadAriaLabel'));
    button.title = t('loadTitle');
    renderIcon(button);

    button.addEventListener('click', async () => {
      if (button.getAttribute('aria-busy') === 'true') return;
      setButtonBusy(button, true);
      try {
        await loadJiraIntoObjectives();
      } finally {
        setButtonBusy(button, false);
      }
    });

    return button;
  }

  function injectObjectivesButton() {
    if (!shouldShowObjectivesButton()) {
      removeObjectivesButtons();
      return false;
    }

    const found = findObjectivesHeading();
    if (!found) {
      logObjectivesMissing();
      return false;
    }

    const { heading, editLink } = found;
    if (heading.querySelector(`.${BUTTON_CLASS}`)) return true;

    const button = createObjectivesButton();
    if (editLink) {
      editLink.insertAdjacentElement('afterend', button);
    } else {
      heading.appendChild(button);
    }
    return true;
  }

  function scheduleInject() {
    window.clearTimeout(objectivesInjectTimer);
    objectivesInjectTimer = window.setTimeout(injectObjectivesButton, 120);
  }

  window.FishHookObjectivesButton = {
    inject: injectObjectivesButton,
  };

  function isFisheyeCruPage() {
    return /\/cru(?:\/|$)/i.test(window.location.pathname);
  }

  function isPageEligible(fisheyeBaseUrl) {
    return Boolean(fisheyeBaseUrl && isCurrentFisheyePage(fisheyeBaseUrl) && isFisheyeCruPage());
  }

  function startObjectivesWatch() {
    injectObjectivesButton();
    if (objectivesWatchStarted) return;
    objectivesWatchStarted = true;

    objectivesObserver = new MutationObserver(scheduleInject);
    objectivesObserver.observe(document.documentElement, { childList: true, subtree: true });

    let attempts = 0;
    objectivesRetryTimer = window.setInterval(() => {
      if (!shouldShowObjectivesButton()) return;
      if (document.querySelector(`.${BUTTON_CLASS}`)) {
        window.clearInterval(objectivesRetryTimer);
        objectivesRetryTimer = null;
        return;
      }
      injectObjectivesButton();
      attempts += 1;
      if (attempts >= 60) {
        window.clearInterval(objectivesRetryTimer);
        objectivesRetryTimer = null;
        logObjectivesMissing();
      }
    }, 500);
  }

  function syncObjectivesButton(fisheyeBaseUrl) {
    if (!isPageEligible(fisheyeBaseUrl)) {
      stopObjectivesWatch();
      return;
    }
    startObjectivesWatch();
  }

  function syncObjectivesAutoLoad(fisheyeBaseUrl) {
    if (!objectivesAutoLoadEnabled || !isPageEligible(fisheyeBaseUrl)) {
      stopObjectivesAutoLoad();
      return;
    }
    startObjectivesAutoLoad();
  }

  async function initObjectivesButtonFeature() {
    await refreshActiveLanguage();

    const fisheyeBaseUrl = await getConfiguredFisheyeBaseUrl();
    objectivesAutoLoadEnabled = await getAutoLoadObjectives();
    experimentalEnabled = await getExperimentalFeatures();
    syncObjectivesButton(fisheyeBaseUrl);
    syncObjectivesAutoLoad(fisheyeBaseUrl);

    if (!isExtensionContextValid()) return;

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;

      if (changes[AUTO_LOAD_OBJECTIVES_KEY]) {
        objectivesAutoLoadEnabled = changes[AUTO_LOAD_OBJECTIVES_KEY].newValue === true;
        getConfiguredFisheyeBaseUrl().then((nextFisheyeBaseUrl) => {
          syncObjectivesAutoLoad(nextFisheyeBaseUrl);
          syncObjectivesButton(nextFisheyeBaseUrl);
        });
      }

      if (changes[EXPERIMENTAL_FEATURES_KEY]) {
        experimentalEnabled = changes[EXPERIMENTAL_FEATURES_KEY].newValue === true;
        // A toast raised under the old setting would keep a retry armed that the
        // user just turned off.
        if (!experimentalEnabled) dismissToast();
      }

      if (changes[FISHEYE_URL_STORAGE_KEY]) {
        getConfiguredFisheyeBaseUrl().then((nextFisheyeBaseUrl) => {
          syncObjectivesButton(nextFisheyeBaseUrl);
          syncObjectivesAutoLoad(nextFisheyeBaseUrl);
        });
      }

      if (changes[LANGUAGE_STORAGE_KEY]) {
        refreshActiveLanguage().then(() => {
          refreshObjectivesButtonLabels();
        });
      }
    });
  }

  function isExtensionContextValid() {
    try {
      return Boolean(chrome.runtime?.id);
    } catch (_) {
      return false;
    }
  }

  async function initDescPanelFeature() {
    descPanelFabEnabled = await getShowDescPanelFab();
    const fisheyeBaseUrl = await getConfiguredFisheyeBaseUrl();
    syncDescFab(fisheyeBaseUrl);

    if (!isExtensionContextValid()) return;

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      // The popup's own toast dies with the popup, so the page raises one too.
      // Not gated on page eligibility: the popup only sends this after a copy it
      // already made on this tab, Jira issue pages included.
      if (message?.type === 'FISHHOOK_SHOW_TOAST') {
        showToast(String(message.message || ''), message.kind === 'error' ? 'error' : 'success');
        sendResponse({ ok: true });
        return false;
      }

      // The popup asks for the key only; it fetches and copies on its own so the
      // clipboard write happens in the focused popup document.
      if (message?.type === 'FISHHOOK_GET_ISSUE_KEY') {
        Promise.all([getConfiguredFisheyeBaseUrl(), getConfiguredJiraBaseUrl()])
          .then(([nextFisheyeBaseUrl, jiraBaseUrl]) => {
            if (!isPageEligible(nextFisheyeBaseUrl)) {
              sendResponse({ ok: false, error: 'UNSUPPORTED_PAGE' });
              return;
            }
            const issueKey = extractIssueKeyFromPage(jiraBaseUrl);
            if (!issueKey) {
              sendResponse({ ok: false, error: 'ISSUE_KEY_NOT_FOUND' });
              return;
            }
            sendResponse({
              ok: true,
              issueKey,
              issueTitle: extractIssueTitleFromPage(issueKey),
            });
          })
          .catch((error) => {
            sendResponse({ ok: false, error: 'ISSUE_KEY_NOT_FOUND', detail: String(error) });
          });
        return true;
      }

      if (message?.type !== 'FISHHOOK_SHOW_DESCRIPTION_PREVIEW') return false;

      getConfiguredFisheyeBaseUrl()
        .then((nextFisheyeBaseUrl) => {
          if (!isPageEligible(nextFisheyeBaseUrl)) {
            sendResponse({ ok: false, error: 'UNSUPPORTED_PAGE' });
            return null;
          }
          return toggleDescriptionPreview();
        })
        .then((result) => {
          if (result) sendResponse(result);
        })
        .catch((error) => {
          sendResponse({ ok: false, error: 'PREVIEW_ERROR', detail: String(error) });
        });
      return true;
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;

      if (changes[SHOW_DESC_PANEL_FAB_KEY]) {
        descPanelFabEnabled = changes[SHOW_DESC_PANEL_FAB_KEY].newValue === true;
        getConfiguredFisheyeBaseUrl().then((nextFisheyeBaseUrl) => {
          syncDescFab(nextFisheyeBaseUrl);
        });
      }

      if (changes[FISHEYE_URL_STORAGE_KEY]) {
        getConfiguredFisheyeBaseUrl().then((nextFisheyeBaseUrl) => {
          syncDescFab(nextFisheyeBaseUrl);
        });
      }
    });
  }

  // Unlike the Objectives button this is not limited to /cru/ review pages: the
  // dashboard, the "My reviews" list and the review titles there carry the same
  // dead issue links.
  function syncIssueLinks(fisheyeBaseUrl, enabled) {
    const linker = window.FishHookIssueLink;
    if (!linker) return;
    if (!enabled || !isCurrentFisheyePage(fisheyeBaseUrl)) {
      linker.stop();
      return;
    }
    getConfiguredJiraBaseUrl().then((jiraBaseUrl) => {
      if (!jiraBaseUrl) {
        linker.stop();
        return;
      }
      linker.start({ jiraBaseUrl, title: t('openJira') });
    });
  }

  // Hover card labels travel as a bag rather than a `t` callback: the module has
  // no language of its own and is restarted when the language changes.
  const HOVERCARD_LABEL_KEYS = [
    'hovercardLoading',
    'hovercardAssignee',
    'hovercardUnassigned',
    'hovercardLoginRequired',
    'hovercardNotFound',
    'hovercardUnreachable',
    'hovercardJiraUrlRequired',
    'hovercardFailed',
  ];

  function buildHovercardLabels() {
    const labels = {};
    for (const key of HOVERCARD_LABEL_KEYS) labels[key] = t(key);
    return labels;
  }

  // The card hangs off the anchors `issue-link.js` creates and off working
  // links into the configured Jira - it follows the link toggle either way.
  function syncIssueHovercard(fisheyeBaseUrl, enabled) {
    const hovercard = window.FishHookIssueHovercard;
    if (!hovercard) return;
    if (!enabled || !isCurrentFisheyePage(fisheyeBaseUrl)) {
      hovercard.stop();
      return;
    }
    getConfiguredJiraBaseUrl().then((jiraBaseUrl) => {
      // Without a Jira path every hover would come back as the same
      // "Jira 경로가 없습니다" card, which is noise, not information.
      if (!jiraBaseUrl) {
        hovercard.stop();
        return;
      }
      hovercard.start({ labels: buildHovercardLabels(), jiraBaseUrl });
    });
  }

  // The rendered-content font size, behind the experimental flag. Unlike the
  // other settings this one has no page eligibility check: the variable lands on
  // `<html>` and only the extension's own CSS reads it, so putting it on every
  // page costs nothing and means the Description panel is already sized before
  // it opens.
  //
  // The flag is read here rather than from `experimentalEnabled`, which
  // `initObjectivesButtonFeature` fills in concurrently - reading it would be a
  // race on the first paint.
  function syncContentFontSize(enabled, raw) {
    if (enabled) FONT_SIZE.apply(document, raw);
    // Off means the size this feature never touched, not the default written
    // out: `clear` takes the variable away and the CSS fallback takes over.
    else FONT_SIZE.clear(document);
  }

  async function initContentFontSize() {
    if (!FONT_SIZE) return;
    let enabled = false;
    let storedSize;
    try {
      const data = await chrome.storage.sync.get([
        FONT_SIZE.STORAGE_KEY,
        EXPERIMENTAL_FEATURES_KEY,
      ]);
      enabled = data[EXPERIMENTAL_FEATURES_KEY] === true;
      storedSize = data[FONT_SIZE.STORAGE_KEY];
    } catch (error) {
      console.warn(LOG, 'Failed to read content font size setting.', error);
    }
    syncContentFontSize(enabled, storedSize);

    if (!isExtensionContextValid()) return;

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      if (!changes[FONT_SIZE.STORAGE_KEY] && !changes[EXPERIMENTAL_FEATURES_KEY]) return;
      if (changes[EXPERIMENTAL_FEATURES_KEY]) {
        enabled = changes[EXPERIMENTAL_FEATURES_KEY].newValue === true;
      }
      if (changes[FONT_SIZE.STORAGE_KEY]) {
        storedSize = changes[FONT_SIZE.STORAGE_KEY].newValue;
      }
      syncContentFontSize(enabled, storedSize);
    });
  }

  async function initIssueLinkFeature() {
    await refreshActiveLanguage();
    const fisheyeBaseUrl = await getConfiguredFisheyeBaseUrl();
    let enabled = await getLinkIssueKeys();
    syncIssueLinks(fisheyeBaseUrl, enabled);

    if (!isExtensionContextValid()) return;

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      if (
        !changes[LINK_ISSUE_KEYS_KEY] &&
        !changes[FISHEYE_URL_STORAGE_KEY] &&
        !changes['fishhook.jiraBaseUrl']
      ) {
        return;
      }
      if (changes[LINK_ISSUE_KEYS_KEY]) {
        enabled = changes[LINK_ISSUE_KEYS_KEY].newValue !== false;
      }
      getConfiguredFisheyeBaseUrl().then((nextFisheyeBaseUrl) => {
        syncIssueLinks(nextFisheyeBaseUrl, enabled);
      });
    });
  }

  // No toggle of its own: the card follows `이슈 키 링크`, which is the feature
  // that puts the anchors on the page for it to hang off.
  async function initIssueHovercardFeature() {
    await refreshActiveLanguage();
    const fisheyeBaseUrl = await getConfiguredFisheyeBaseUrl();
    let linkEnabled = await getLinkIssueKeys();
    syncIssueHovercard(fisheyeBaseUrl, linkEnabled);

    if (!isExtensionContextValid()) return;

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      const watched = [
        LINK_ISSUE_KEYS_KEY,
        FISHEYE_URL_STORAGE_KEY,
        LANGUAGE_STORAGE_KEY,
        'fishhook.jiraBaseUrl',
      ];
      if (!watched.some((key) => changes[key])) return;
      if (changes[LINK_ISSUE_KEYS_KEY]) {
        linkEnabled = changes[LINK_ISSUE_KEYS_KEY].newValue !== false;
      }
      // A language change has to go through `start()` again: the labels were
      // handed over by value when the card was armed.
      refreshActiveLanguage()
        .then(() => getConfiguredFisheyeBaseUrl())
        .then((nextFisheyeBaseUrl) => {
          syncIssueHovercard(nextFisheyeBaseUrl, linkEnabled);
        });
    });
  }

  initObjectivesButtonFeature().catch((error) => {
    console.warn(LOG, 'Failed to initialize Fisheye content script.', error);
  });

  initDescPanelFeature().catch((error) => {
    console.warn(LOG, 'Failed to initialize Description panel feature.', error);
  });

  initIssueLinkFeature().catch((error) => {
    console.warn(LOG, 'Failed to initialize Jira issue key links.', error);
  });

  initIssueHovercardFeature().catch((error) => {
    console.warn(LOG, 'Failed to initialize the issue key hovercard.', error);
  });

  initContentFontSize().catch((error) => {
    console.warn(LOG, 'Failed to initialize the content font size.', error);
  });
})();
