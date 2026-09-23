'use strict';

// A small card that appears when the mouse rests on a linked issue key, so a
// dashboard or review list answers "what is GS-12345?" without opening a tab.
//
// It shows three fields and no more - status, summary, assignee. That is what
// makes a list row readable; anything else turns a tooltip into a second issue
// view and needs the full Description fetch to fill it.
//
// The card attaches to two kinds of anchor. `.fishhook-issue-link` is what
// `content/issue-link.js` creates, so its key has already passed that module's
// shape rule, and a key inside a diff or a code block - which never becomes a
// link - cannot open a card either. The other is a working link Fisheye or a
// comment author already wrote to the configured Jira
// (`https://jira.example.com/browse/GS-12345`): the linker leaves it alone
// because nothing is wrong with it, so the key comes from its href instead.
(function () {
  'use strict';

  if (window.FishHookIssueHovercard) return;

  const LOG = '[fishhook][issue-hovercard]';
  const CARD_CLASS = 'fishhook-issue-hovercard';
  const CARD_ID = 'fishhook-issue-hovercard';
  const LINK_SELECTOR = '.fishhook-issue-link';
  const KEY_ATTR = 'data-fishhook-issue-key';
  // Hover intent. A mouse crossing a list of keys on its way somewhere else
  // would otherwise fire one Jira request per key it passed over.
  const OPEN_DELAY_MS = 320;
  // Long enough that jitter on the edge of a short key does not flicker the card.
  const CLOSE_DELAY_MS = 120;
  const GAP = 8;
  const MARGIN = 8;

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // The error text is the one thing worth saying out loud here: a card that just
  // goes blank reads as "this issue has no title". Each code gets the shortest
  // sentence that tells the user what to do next.
  function errorLabelKey(error) {
    switch (String(error || '')) {
      case 'JIRA_LOGIN_REQUIRED':
      case 'JIRA_PERMISSION_REQUIRED':
        return 'hovercardLoginRequired';
      case 'JIRA_ISSUE_NOT_FOUND':
      case 'INVALID_ISSUE_KEY':
        return 'hovercardNotFound';
      case 'JIRA_UNREACHABLE':
        return 'hovercardUnreachable';
      case 'JIRA_URL_NOT_CONFIGURED':
        return 'hovercardJiraUrlRequired';
      default:
        return 'hovercardFailed';
    }
  }

  // Background response -> what the card renders. `DESCRIPTION_NOT_FOUND` cannot
  // reach here: the meta-only fetch never looks at the description.
  function describeResult(result, issueKey) {
    if (result && result.ok) {
      return {
        state: 'ready',
        issueKey,
        issueTitle: result.issueTitle,
        status: result.status,
        assignee: result.assignee,
      };
    }
    return { state: 'error', issueKey, messageKey: errorLabelKey(result && result.error) };
  }

  function buildHead(view) {
    const key = escapeHtml(String(view.issueKey || '').trim());
    // Reused from the Objectives banner so a status reads the same colour here
    // and there - the lozenge palette comes from `statusCategory`, not the name.
    const status =
      view.state === 'ready' && window.FishHookIssueMeta
        ? window.FishHookIssueMeta.buildStatus(view.status)
        : '';
    return (
      `<div class="${CARD_CLASS}__head">` +
      `<span class="${CARD_CLASS}__key">${key}</span>` +
      status +
      `</div>`
    );
  }

  function buildBody(view, labels) {
    const text = labels || {};
    if (view.state === 'loading') {
      return `<p class="${CARD_CLASS}__hint">${escapeHtml(text.hovercardLoading || 'Loading…')}</p>`;
    }
    if (view.state === 'error') {
      const message = text[view.messageKey] || text.hovercardFailed || 'Could not load the issue.';
      return (
        `<p class="${CARD_CLASS}__hint ${CARD_CLASS}__hint--error">${escapeHtml(message)}</p>`
      );
    }

    const title = String(view.issueTitle || '').trim();
    const assignee = String(view.assignee?.name || '').trim();
    const parts = [];
    if (title) parts.push(`<p class="${CARD_CLASS}__title">${escapeHtml(title)}</p>`);
    // Unassigned is a real answer to "who is on this?", so the row stays and
    // says so rather than disappearing like an empty optional field.
    parts.push(
      `<p class="${CARD_CLASS}__assignee">` +
        `<span class="${CARD_CLASS}__label">${escapeHtml(text.hovercardAssignee || 'Assignee')}</span>` +
        `<span class="${CARD_CLASS}__value${assignee ? '' : ` ${CARD_CLASS}__value--empty`}">` +
        `${escapeHtml(assignee || text.hovercardUnassigned || 'Unassigned')}</span>` +
        `</p>`
    );
    return parts.join('');
  }

  function buildCardHtml(view, labels) {
    const state = view && view.state ? view : { state: 'loading', issueKey: '' };
    return buildHead(state) + buildBody(state, labels);
  }

  // Below the key by default, flipped above only when it does not fit below and
  // does fit above. The left edge lines up with the key and is then pulled back
  // inside the viewport, which is what keeps a card readable on a key sitting at
  // the right edge of a wide dashboard table.
  function resolvePlacement(rect, size, viewport, options = {}) {
    const gap = Number.isFinite(options.gap) ? options.gap : GAP;
    const margin = Number.isFinite(options.margin) ? options.margin : MARGIN;
    const width = Number(size?.width) || 0;
    const height = Number(size?.height) || 0;

    const fitsBelow = rect.bottom + gap + height + margin <= viewport.height;
    const fitsAbove = rect.top - gap - height - margin >= 0;
    const placement = fitsBelow || !fitsAbove ? 'below' : 'above';

    const rawTop = placement === 'below' ? rect.bottom + gap : rect.top - gap - height;
    const maxTop = Math.max(margin, viewport.height - margin - height);
    const top = Math.min(Math.max(rawTop, margin), maxTop);

    const maxLeft = Math.max(margin, viewport.width - margin - width);
    const left = Math.min(Math.max(rect.left, margin), maxLeft);

    return { left, top, placement };
  }

  function issueKeyOf(link, jiraBaseUrl) {
    if (!link) return '';
    const attr = link.getAttribute ? link.getAttribute(KEY_ATTR) : '';
    const key = String(attr || '').trim().toUpperCase();
    if (key) return key;
    // `link.href` rather than the attribute: it is already resolved, so a
    // relative `/browse/GS-1` on the Fisheye host is seen as Fisheye's, not Jira's.
    const fromHref = jiraBaseUrl
      ? window.FishHookIssueLink?.issueKeyFromJiraHref(link.href, jiraBaseUrl)
      : '';
    if (fromHref) return fromHref;
    // A link from an older render, or one whose text is the key itself. A
    // rewritten anchor can carry the whole review title as its text, so the
    // shape check has to agree before that text is used as a key.
    const text = String(link.textContent || '').trim().toUpperCase();
    return window.FishHookIssueLink?.isLinkableKey(text) ? text : '';
  }

  let card = null;
  let settings = null;
  let activeLink = null;
  let openTimer = null;
  let closeTimer = null;
  let bound = false;
  // The link carries `title="Jira로 이동 (GS-12345)"`, and the browser would pop
  // that native tooltip on top of the card a moment later. It is put back the
  // moment the card closes, so a user with the card disabled - or one who never
  // waits for it - still gets the tooltip.
  let suppressedTitle = null;
  // Successful lookups only. A login error must not stick to a key for the life
  // of the page - logging in on another tab has to be enough to fix it.
  const cache = new Map();
  const inflight = new Map();

  function isExtensionContextValid() {
    try {
      return Boolean(chrome?.runtime?.id);
    } catch (_) {
      return false;
    }
  }

  function fetchMeta(issueKey) {
    if (cache.has(issueKey)) return Promise.resolve(cache.get(issueKey));
    if (inflight.has(issueKey)) return inflight.get(issueKey);

    const request = new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          { type: 'FISHHOOK_FETCH_JIRA_CONTENT', issueKey, metaOnly: true },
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
    }).then((result) => {
      inflight.delete(issueKey);
      if (result && result.ok) cache.set(issueKey, result);
      return result;
    });

    inflight.set(issueKey, request);
    return request;
  }

  function ensureCard() {
    if (card && card.isConnected) return card;
    card = document.createElement('div');
    card.className = CARD_CLASS;
    card.id = CARD_ID;
    card.setAttribute('role', 'tooltip');
    document.body.appendChild(card);
    return card;
  }

  function place(link) {
    if (!card) return;
    const position = resolvePlacement(
      link.getBoundingClientRect(),
      { width: card.offsetWidth, height: card.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight }
    );
    card.style.left = `${position.left}px`;
    card.style.top = `${position.top}px`;
    card.setAttribute('data-placement', position.placement);
  }

  function render(link, view) {
    if (!document.body) return;
    const element = ensureCard();
    element.innerHTML = buildCardHtml(view, settings?.labels);
    element.classList.add(`${CARD_CLASS}--visible`);
    place(link);
  }

  function hide() {
    window.clearTimeout(openTimer);
    window.clearTimeout(closeTimer);
    openTimer = null;
    closeTimer = null;
    releaseActiveLink();
    if (card) card.classList.remove(`${CARD_CLASS}--visible`);
  }

  // Hand the link back what we borrowed from it. Called both when the card
  // closes and when it moves straight from one key to the next, which is the
  // common case in a list and never passes through `hide()`.
  function releaseActiveLink() {
    if (activeLink) {
      try {
        activeLink.removeAttribute('aria-describedby');
      } catch (_) {
        // Removed by a Fisheye redraw.
      }
    }
    activeLink = null;
    restoreNativeTooltip();
  }

  // `title=""`, not `removeAttribute`. A native tooltip is inherited from the
  // nearest ancestor that has a `title`, and Fisheye puts one on the containers
  // around an issue key - the review title element, the list row. Taking our own
  // title off would just hand the tooltip to that ancestor, which is exactly the
  // Fisheye tooltip this card is meant to replace. An empty title says "this
  // element has no advisory text" and stops the lookup there.
  function suppressNativeTooltip(link) {
    restoreNativeTooltip();
    const value = link.getAttribute('title');
    link.setAttribute('title', '');
    suppressedTitle = { link, value };
  }

  function restoreNativeTooltip() {
    if (!suppressedTitle) return;
    const { link, value } = suppressedTitle;
    suppressedTitle = null;
    try {
      if (value == null) link.removeAttribute('title');
      else link.setAttribute('title', value);
    } catch (_) {
      // The node was removed by a Fisheye redraw; nothing left to restore to.
    }
  }

  function open(link) {
    const issueKey = issueKeyOf(link, settings?.jiraBaseUrl);
    if (!issueKey || !link.isConnected) return;
    releaseActiveLink();
    activeLink = link;
    suppressNativeTooltip(link);
    link.setAttribute('aria-describedby', CARD_ID);
    render(link, { state: 'loading', issueKey });

    fetchMeta(issueKey).then((result) => {
      // The pointer moved on while the request was in flight; the card either
      // belongs to another key by now or is gone.
      if (activeLink !== link) return;
      render(link, describeResult(result, issueKey));
    });
  }

  function scheduleOpen(link, delay) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
    if (activeLink === link) return;
    window.clearTimeout(openTimer);
    openTimer = window.setTimeout(() => {
      openTimer = null;
      try {
        open(link);
      } catch (error) {
        console.warn(LOG, 'Failed to open the issue hovercard.', error);
      }
    }, delay);
  }

  function scheduleClose() {
    window.clearTimeout(openTimer);
    openTimer = null;
    if (closeTimer !== null) return;
    closeTimer = window.setTimeout(hide, CLOSE_DELAY_MS);
  }

  function linkFromEvent(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return null;
    const own = target.closest(LINK_SELECTOR);
    if (own) return own;
    const anchor = target.closest('a[href]');
    // The Description panel counts too: its body is the issue rendered by Jira,
    // and a pasted issue URL there is as worth a card as one in a comment.
    if (!anchor) return null;
    const key = window.FishHookIssueLink?.issueKeyFromJiraHref(
      anchor.href,
      settings?.jiraBaseUrl
    );
    return key ? anchor : null;
  }

  function onPointerOver(event) {
    if (!settings) return;
    const link = linkFromEvent(event);
    if (!link) {
      if (activeLink || openTimer !== null) scheduleClose();
      return;
    }
    scheduleOpen(link, OPEN_DELAY_MS);
  }

  function onFocusIn(event) {
    if (!settings) return;
    const link = linkFromEvent(event);
    // Tabbing onto a key is deliberate, so there is no hover intent to wait out.
    if (link) scheduleOpen(link, 0);
    else if (activeLink) scheduleClose();
  }

  function onFocusOut() {
    if (activeLink) scheduleClose();
  }

  // The card is anchored in viewport coordinates and does not follow the page,
  // so anything that moves the key closes it instead of dragging it along.
  function onDismiss() {
    if (activeLink || openTimer !== null) hide();
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') onDismiss();
  }

  function bindListeners() {
    if (bound) return;
    document.addEventListener('mouseover', onPointerOver, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onDismiss, true);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('blur', onDismiss);
    bound = true;
  }

  function unbindListeners() {
    if (!bound) return;
    document.removeEventListener('mouseover', onPointerOver, true);
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', onDismiss, true);
    window.removeEventListener('resize', onDismiss);
    window.removeEventListener('blur', onDismiss);
    bound = false;
  }

  function start(options = {}) {
    if (!isExtensionContextValid()) return;
    settings = { labels: options.labels || {}, jiraBaseUrl: options.jiraBaseUrl || '' };
    bindListeners();
  }

  function stop() {
    hide();
    unbindListeners();
    settings = null;
    if (card && card.isConnected) card.remove();
    card = null;
    // Kept across a toggle: the issues did not change, only whether we show them.
  }

  window.FishHookIssueHovercard = {
    CARD_CLASS,
    KEY_ATTR,
    errorLabelKey,
    describeResult,
    suppressNativeTooltip,
    restoreNativeTooltip,
    buildCardHtml,
    resolvePlacement,
    issueKeyOf,
    start,
    stop,
  };
})();
