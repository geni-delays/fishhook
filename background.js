'use strict';

// Service worker: storage, network and the message contract. Everything that
// only transforms a Jira response lives in src/ and is unit tested there.
//
// importScripts order is the dependency order — jira-html has no deps,
// jira-media builds on it, jira-adf-restore on both plus the ADF renderers, and
// jira-issue-parse on all of them. Reordering these breaks at runtime only.
// review-inbox stands alone and only feeds the toolbar badge.
importScripts('src/adf-html.js');
importScripts('src/adf-markdown.js');
importScripts('src/jira-html.js');
importScripts('src/jira-media.js');
importScripts('src/jira-adf-restore.js');
importScripts('src/jira-issue-parse.js');
importScripts('src/review-inbox.js');

const {
  TS_ISSUE_FIELD_ID,
  parseIssueDescription,
  parseIssueTitle,
  parseIssueVersions,
  parseIssueType,
  parseIssueStatus,
  parseIssueAssignee,
  parseTsIssues,
  parseAttachmentList,
} = self.FishHookJiraIssueParse;

const JIRA_URL_STORAGE_KEY = 'fishhook.jiraBaseUrl';
const TS_JIRA_URL_STORAGE_KEY = 'fishhook.tsJiraBaseUrl';
const FISHEYE_URL_STORAGE_KEY = 'fishhook.fisheyeBaseUrl';
// Dropped in 0.15.0: the Objectives button is always available now.
const OBSOLETE_SHOW_OBJECTIVES_BUTTON_KEY = 'fishhook.showObjectivesButton';
const LOG = '[fishhook][background]';

// `keepPath` keeps a context path such as `https://tech.example.com/jira`,
// which the TS Jira path needs; the main Jira/Fisheye hosts stay path-less.
function normalizeBaseUrl(raw, options = {}) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname || !/^https?:$/.test(url.protocol)) return null;
    url.hash = '';
    url.search = '';
    if (!options.keepPath) url.pathname = '';
    return url.toString().replace(/\/$/, '');
  } catch (_) {
    return null;
  }
}

async function getJiraBaseUrl() {
  const data = await chrome.storage.sync.get(JIRA_URL_STORAGE_KEY);
  return normalizeBaseUrl(data[JIRA_URL_STORAGE_KEY]);
}

// Optional: when unset, TS issue keys link to the main Jira instead.
async function getTsJiraBaseUrl() {
  const data = await chrome.storage.sync.get(TS_JIRA_URL_STORAGE_KEY);
  return normalizeBaseUrl(data[TS_JIRA_URL_STORAGE_KEY], { keepPath: true });
}

// Cloud and Server/DC answer on different API versions, so each is tried in turn.
const ATTEMPT_VERSIONS = ['3', '2', 'latest'];

// The hovercard shows three fields and nothing else, so it asks for three fields
// and skips `expand=renderedFields` — the description render is the expensive
// part of this response, and a list page can fire one request per key hovered.
const META_ONLY_FIELDS = 'summary,status,assignee';

async function fetchJiraIssue(issueKey, options = {}) {
  const includeVideo = options.includeVideo !== false;
  const includeMarkdown = options.includeMarkdown === true;
  const metaOnly = options.metaOnly === true;
  const key = String(issueKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key)) {
    return { ok: false, error: 'INVALID_ISSUE_KEY' };
  }

  const jiraBaseUrl = await getJiraBaseUrl();
  if (!jiraBaseUrl) {
    return { ok: false, error: 'JIRA_URL_NOT_CONFIGURED' };
  }

  // Only the TS issue tag needs it, and that tag is not in the meta-only payload.
  const tsJiraBaseUrl = metaOnly ? null : await getTsJiraBaseUrl();
  const issueUrl = `${jiraBaseUrl}/browse/${encodeURIComponent(key)}`;
  const query = metaOnly
    ? `fields=${META_ONLY_FIELDS}`
    : `fields=summary,description,attachment,project,issuetype,status,fixVersions,versions,` +
      `${TS_ISSUE_FIELD_ID}&expand=renderedFields`;

  let networkErrors = 0;
  let sawNotFound = false;
  for (const version of ATTEMPT_VERSIONS) {
    const apiUrl = `${jiraBaseUrl}/rest/api/${version}/issue/${encodeURIComponent(key)}?${query}`;

    try {
      const response = await fetch(apiUrl, {
        credentials: 'include',
        redirect: 'follow',
        headers: { Accept: 'application/json' },
      });

      if (response.status === 401 || response.status === 403) {
        return { ok: false, error: 'JIRA_LOGIN_REQUIRED', issueKey: key, issueUrl };
      }

      // Jira Cloud answers an anonymous REST request with 404, not 401 — it
      // refuses to say whether the issue exists. So a 404 is not conclusive on
      // its own; the session gets checked once the versions are exhausted.
      if (response.status === 404) {
        sawNotFound = true;
      }

      if (!response.ok) {
        // The status alone cannot tell a wrong base URL (a 404 from a stripped
        // context path) from an issue key that does not exist there, so the
        // requested URL goes into the log too.
        console.info(LOG, 'Jira API returned non-ok status.', {
          version,
          status: response.status,
          issueKey: key,
          apiUrl,
        });
        continue;
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return { ok: false, error: 'JIRA_LOGIN_REQUIRED', issueKey: key, issueUrl };
      }

      const json = await response.json();
      const issueTitle = parseIssueTitle(json);
      // No description was requested, so there is no `DESCRIPTION_NOT_FOUND`
      // branch to fall through to: an issue with an empty description is a
      // perfectly good hovercard.
      if (metaOnly) {
        return {
          ok: true,
          issueKey: key,
          issueUrl,
          issueTitle,
          status: parseIssueStatus(json),
          assignee: parseIssueAssignee(json),
        };
      }
      const meta = {
        ...parseIssueVersions(json, jiraBaseUrl, key),
        issueType: parseIssueType(json),
        status: parseIssueStatus(json),
        tsIssues: parseTsIssues(json, jiraBaseUrl, tsJiraBaseUrl),
        attachments: parseAttachmentList(json, jiraBaseUrl),
      };
      const parsed = parseIssueDescription(json, jiraBaseUrl, { includeVideo, includeMarkdown });
      if (parsed) {
        return {
          ok: true,
          issueKey: key,
          issueUrl,
          issueTitle,
          ...meta,
          ...parsed,
        };
      }
      if (issueTitle) {
        return {
          ok: false,
          error: 'DESCRIPTION_NOT_FOUND',
          issueKey: key,
          issueUrl,
          issueTitle,
          ...meta,
        };
      }
    } catch (error) {
      // fetch only throws when the request never got an answer — wrong host,
      // DNS failure, VPN down, connection refused.
      networkErrors += 1;
      console.warn(LOG, 'Jira fetch failed.', {
        version,
        error: String(error),
        issueKey: key,
        apiUrl,
      });
    }
  }

  // Every attempt failed to reach the server, so the issue may well exist and
  // have a description. Saying "description not found" here sends the user
  // looking at the wrong thing.
  if (networkErrors === ATTEMPT_VERSIONS.length) {
    return { ok: false, error: 'JIRA_UNREACHABLE', issueKey: key, issueUrl };
  }

  if (sawNotFound) {
    const session = await checkJiraSession(jiraBaseUrl);
    if (session === 'anonymous') {
      return { ok: false, error: 'JIRA_LOGIN_REQUIRED', issueKey: key, issueUrl };
    }
    if (session === 'active') {
      // The session is fine, so the 404 was about this issue: it does not exist
      // on this site, or this account cannot see it.
      return { ok: false, error: 'JIRA_ISSUE_NOT_FOUND', issueKey: key, issueUrl };
    }
  }

  return { ok: false, error: 'DESCRIPTION_NOT_FOUND', issueKey: key, issueUrl };
}

// Is the browser logged in to this Jira? Used only to read a 404, which Jira
// Cloud returns both for "no such issue" and for "not logged in".
async function checkJiraSession(jiraBaseUrl) {
  for (const version of ATTEMPT_VERSIONS) {
    try {
      const response = await fetch(`${jiraBaseUrl}/rest/api/${version}/myself`, {
        credentials: 'include',
        redirect: 'follow',
        headers: { Accept: 'application/json' },
      });

      if (response.status === 401 || response.status === 403) return 'anonymous';
      if (!response.ok) continue;
      // Cloud sends an anonymous browser to id.atlassian.com and Server/DC to its
      // own login form — either way the body is HTML, not the account JSON.
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return 'anonymous';
      return 'active';
    } catch (error) {
      console.warn(LOG, 'Jira session check failed.', { version, error: String(error) });
    }
  }
  return 'unknown';
}

function isAllowedJiraAttachmentUrl(url, jiraBaseUrl) {
  const value = String(url || '').trim();
  if (!value || !jiraBaseUrl) return false;
  try {
    const parsed = new URL(value);
    const base = new URL(jiraBaseUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.hostname !== base.hostname) return false;
    return /\/(?:rest\/api\/(?:3|2|latest)\/attachment\/content|secure\/attachment)\//i.test(
      parsed.pathname
    );
  } catch (_) {
    return false;
  }
}

// chrome.runtime.sendMessage serializes with JSON, not structured clone. An
// ArrayBuffer crosses the boundary as `{}`, and `new Blob([{}])` silently
// becomes the 15-byte string "[object Object]" — a broken image, a markdown
// preview showing that literal text. Bytes have to travel as a string.
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  // String.fromCharCode.apply overflows the stack past ~64k arguments.
  const CHUNK = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + CHUNK));
  }
  return btoa(binary);
}

async function fetchJiraAttachment(url) {
  const jiraBaseUrl = await getJiraBaseUrl();
  if (!jiraBaseUrl) {
    return { ok: false, error: 'JIRA_URL_NOT_CONFIGURED' };
  }

  const normalizedUrl = String(url || '').trim();
  if (!isAllowedJiraAttachmentUrl(normalizedUrl, jiraBaseUrl)) {
    return { ok: false, error: 'INVALID_ATTACHMENT_URL' };
  }

  try {
    const response = await fetch(normalizedUrl, {
      credentials: 'include',
      redirect: 'follow',
    });

    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: 'JIRA_LOGIN_REQUIRED' };
    }

    if (!response.ok) {
      return { ok: false, error: `HTTP_${response.status}` };
    }

    const buffer = await response.arrayBuffer();
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    return { ok: true, base64: arrayBufferToBase64(buffer), contentType };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

const reviewInbox = self.FishHookReviewInbox;

// Asks Crucible how many reviews are waiting on the logged-in user. The browser's
// Fisheye session cookie rides along, so no credentials are stored here.
async function fetchReviewInbox(fisheyeBaseUrl) {
  const apiUrl = `${fisheyeBaseUrl}${reviewInbox.TO_REVIEW_PATH}`;
  try {
    const response = await fetch(apiUrl, {
      credentials: 'include',
      redirect: 'follow',
      headers: { Accept: 'application/json' },
    });
    if (response.status === 401 || response.status === 403) return { status: 'login' };
    if (!response.ok) {
      console.info(LOG, 'Review inbox returned non-ok status.', {
        status: response.status,
        apiUrl,
      });
      return { status: 'error' };
    }
    // An expired session is redirected to the Fisheye login form, which answers
    // 200 with HTML.
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return { status: 'login' };
    const count = reviewInbox.countToReview(await response.json());
    if (count === null) return { status: 'error' };
    return { status: 'ok', count };
  } catch (error) {
    console.warn(LOG, 'Review inbox fetch failed.', { error: String(error), apiUrl });
    return { status: 'error' };
  }
}

async function getReviewInboxSettings() {
  const data = await chrome.storage.sync.get([
    FISHEYE_URL_STORAGE_KEY,
    reviewInbox.ENABLED_STORAGE_KEY,
    reviewInbox.INTERVAL_STORAGE_KEY,
  ]);
  return {
    fisheyeBaseUrl: normalizeBaseUrl(data[FISHEYE_URL_STORAGE_KEY]),
    enabled: reviewInbox.isEnabled(data[reviewInbox.ENABLED_STORAGE_KEY]),
    intervalMinutes: reviewInbox.normalizeInterval(data[reviewInbox.INTERVAL_STORAGE_KEY]),
  };
}

async function applyReviewInboxBadge(state) {
  const badge = reviewInbox.badgeFor(state);
  await chrome.action.setBadgeBackgroundColor({ color: badge.color });
  await chrome.action.setBadgeTextColor?.({ color: '#FFFFFF' });
  await chrome.action.setBadgeText({ text: badge.text });
}

// The service worker wakes up many times between alarms, and recreating the
// alarm on every wake would push the next check back each time. It is only
// replaced when missing or when the interval changed.
async function ensureReviewInboxAlarm(intervalMinutes) {
  const existing = await chrome.alarms.get(reviewInbox.ALARM_NAME);
  if (existing?.periodInMinutes === intervalMinutes) return;
  await chrome.alarms.create(reviewInbox.ALARM_NAME, {
    delayInMinutes: intervalMinutes,
    periodInMinutes: intervalMinutes,
  });
}

async function refreshReviewInbox() {
  const settings = await getReviewInboxSettings();
  if (!settings.enabled || !settings.fisheyeBaseUrl) {
    await chrome.alarms.clear(reviewInbox.ALARM_NAME);
    await applyReviewInboxBadge({ status: 'off' });
    return { status: 'off' };
  }
  await ensureReviewInboxAlarm(settings.intervalMinutes);
  const state = await fetchReviewInbox(settings.fisheyeBaseUrl);
  await applyReviewInboxBadge(state);
  return state;
}

function refreshReviewInboxSafely() {
  refreshReviewInbox().catch((error) => {
    console.warn(LOG, 'Review inbox refresh failed.', error);
  });
}

// Finishing a review happens on a Fisheye page, so a Fisheye page load is the
// moment the count most likely changed. Throttled: one review page fires
// several `complete` events (frames, in-page navigation).
const REVIEW_INBOX_PAGE_REFRESH_MS = 30 * 1000;
let lastPageTriggeredRefresh = 0;

async function onTabUpdatedForReviewInbox(tabUrl) {
  const now = Date.now();
  if (now - lastPageTriggeredRefresh < REVIEW_INBOX_PAGE_REFRESH_MS) return;
  const { fisheyeBaseUrl, enabled } = await getReviewInboxSettings();
  if (!enabled || !fisheyeBaseUrl) return;
  let origin;
  try {
    origin = new URL(tabUrl).origin;
  } catch (_) {
    return;
  }
  if (origin !== new URL(fisheyeBaseUrl).origin) return;
  lastPageTriggeredRefresh = now;
  await refreshReviewInbox();
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === reviewInbox.ALARM_NAME) refreshReviewInboxSafely();
});

chrome.runtime.onStartup.addListener(refreshReviewInboxSafely);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  if (
    FISHEYE_URL_STORAGE_KEY in changes ||
    reviewInbox.ENABLED_STORAGE_KEY in changes ||
    reviewInbox.INTERVAL_STORAGE_KEY in changes
  ) {
    refreshReviewInboxSafely();
  }
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab?.url) return;
  onTabUpdatedForReviewInbox(tab.url).catch((error) => {
    console.warn(LOG, 'Review inbox page refresh failed.', error);
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'FISHHOOK_FETCH_JIRA_ATTACHMENT') {
    fetchJiraAttachment(message.url)
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message?.type !== 'FISHHOOK_FETCH_JIRA_CONTENT') return false;

  fetchJiraIssue(message.issueKey, {
    includeVideo: message.includeVideo !== false,
    includeMarkdown: message.includeMarkdown === true,
    metaOnly: message.metaOnly === true,
  })
    .then((result) => sendResponse(result))
    .catch((error) => sendResponse({ ok: false, error: String(error) }));
  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  try {
    await chrome.storage.sync.remove(OBSOLETE_SHOW_OBJECTIVES_BUTTON_KEY);
  } catch (error) {
    console.warn(LOG, 'Failed to clean up obsolete settings.', error);
  }
  refreshReviewInboxSafely();
});
