'use strict';

// Turns `GS-12345` text on Fisheye pages into a link to the configured Jira,
// the way Jira Cloud underlines an issue key inline.
//
// Fisheye renders its own issue links through the server-side Application Link,
// so when that link is not wired up to Jira Cloud the anchor is dead and the
// tooltip reads "Authenticate to see this issue" no matter how the browser is
// logged in. Being logged in here does not help: it is the Fisheye server, not
// the browser, that failed to read the issue. So this module ignores what
// Fisheye resolved and points at `fishhook.jiraBaseUrl` itself - both by
// wrapping bare text and by rewriting those dead anchors.
//
// Scoping is by exclusion rather than by a list of Fisheye containers: the
// class names of the review title, the comment stream and the dashboard tables
// differ between Fisheye versions, and a missed selector would silently do
// nothing. Skipping code-bearing subtrees instead keeps `GS-123`-shaped strings
// inside a diff from turning into links, which is the only case that matters.
(function () {
  'use strict';

  if (window.FishHookIssueLink) return;

  const LOG = '[fishhook][issue-link]';
  const LINK_CLASS = 'fishhook-issue-link';
  // Fisheye's ajax redraws arrive in bursts; one pass per burst is enough.
  const DEBOUNCE_MS = 200;
  const DONE_ATTR = 'data-fishhook-issue-link';
  const KEY_ATTR = 'data-fishhook-issue-key';
  // Exactly two letters before the dash, digits of any length after it. The
  // looser `[A-Z][A-Z0-9]+` shape also matched UTF-8, SHA-256, ISO-8601 and
  // CVE-2024, which turn up in review titles often enough to matter. Every
  // project key here is two letters, so the tighter rule costs nothing.
  const ISSUE_KEY_RE = /\b([A-Z]{2}-\d+)\b/g;
  const ISSUE_KEY_EXACT_RE = /^[A-Z]{2}-\d+$/;
  // Crucible review keys live on this same Fisheye host and are not Jira issues.
  // `RGS-` cannot reach here any more - three letters - but `CR-` still can.
  const REVIEW_KEY_RE = /^CR-\d+$/;
  const BROWSE_HREF_RE = /\/browse\/([A-Z]{2}-\d+)(?:[/?#]|$)/i;
  // A review title carries its issue key at the front, optionally behind the
  // review key Fisheye labels it with. Anything further along is a mention.
  const ISSUE_KEY_AT_START_RE = /^\s*(?:(?:RGS|CR)-\d+\s*[:\-–—]?\s*)?([A-Z]{2}-\d+)\b/i;

  // Tags whose text is code, markup or form state - never prose with a key in it.
  const SKIP_TAGS = new Set([
    'A', 'PRE', 'CODE', 'KBD', 'SAMP', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION',
    'BUTTON', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'CANVAS', 'TEMPLATE',
  ]);
  // Fisheye names its diff and syntax-highlight containers with these fragments.
  // `fishhook` is in the list because the injected Jira body links its own keys.
  const SKIP_CLASS_PARTS = ['diff', 'code', 'source', 'syntax', 'crucible-source', 'fishhook'];

  function normalizeKey(raw) {
    return String(raw == null ? '' : raw).trim().toUpperCase();
  }

  function isLinkableKey(raw) {
    const key = normalizeKey(raw);
    return ISSUE_KEY_EXACT_RE.test(key) && !REVIEW_KEY_RE.test(key);
  }

  // Used by `fisheye-content.js` to decide which issue a review page is about:
  // "GS-99 수정 (GS-12 후속)" is about GS-99, so only the front of the title
  // counts and a key mentioned later never wins.
  function pickIssueKeyAtStart(raw) {
    const match = String(raw == null ? '' : raw).trim().match(ISSUE_KEY_AT_START_RE);
    if (!match) return null;
    const key = normalizeKey(match[1]);
    return isLinkableKey(key) ? key : null;
  }

  function buildIssueUrl(jiraBaseUrl, key) {
    const base = String(jiraBaseUrl || '').trim().replace(/\/+$/, '');
    if (!base || !isLinkableKey(key)) return '';
    return `${base}/browse/${encodeURIComponent(normalizeKey(key))}`;
  }

  // The key a working Jira link points at, or ''. Only links into the
  // configured Jira count - the hovercard asks that Jira about the key, so a
  // `/browse/GS-1` on some other host would come back as a different issue.
  // A base with a path (`tech.example.com/jira`) has to match as a prefix too.
  function issueKeyFromJiraHref(href, jiraBaseUrl) {
    let target;
    let base;
    try {
      target = new URL(String(href || ''));
      base = new URL(String(jiraBaseUrl || '').trim().replace(/\/+$/, ''));
    } catch (_) {
      return '';
    }
    if (target.origin !== base.origin) return '';
    const basePath = base.pathname.replace(/\/+$/, '');
    const path = target.pathname;
    if (basePath && path.slice(0, basePath.length + 1) !== `${basePath}/`) return '';
    const match = path.slice(basePath.length).match(/^\/browse\/([^/]+)\/?$/i);
    if (!match) return '';
    let key;
    try {
      key = normalizeKey(decodeURIComponent(match[1]));
    } catch (_) {
      return '';
    }
    return isLinkableKey(key) ? key : '';
  }

  // Splits a run of text into plain pieces and issue-key pieces, so the caller
  // can rebuild the node with only the keys wrapped.
  function splitByIssueKey(raw) {
    const text = String(raw == null ? '' : raw);
    if (!text) return [];

    const segments = [];
    let cursor = 0;
    let match;
    ISSUE_KEY_RE.lastIndex = 0;
    while ((match = ISSUE_KEY_RE.exec(text)) !== null) {
      if (!isLinkableKey(match[1])) continue;
      if (match.index > cursor) segments.push({ text: text.slice(cursor, match.index) });
      segments.push({ text: match[0], key: normalizeKey(match[1]) });
      cursor = match.index + match[0].length;
    }
    if (!segments.length) return [];
    if (cursor < text.length) segments.push({ text: text.slice(cursor) });
    return segments;
  }

  function hasSkippedClass(className) {
    const value = String(className || '').toLowerCase();
    if (!value) return false;
    return SKIP_CLASS_PARTS.some((part) => value.includes(part));
  }

  // A node handed over by the observer can sit anywhere, including inside a
  // subtree the initial pass had rejected, so the ancestors are checked too.
  function hasSkippedAncestor(node) {
    let current = node && node.parentElement;
    while (current) {
      if (shouldSkipElement(current)) return true;
      current = current.parentElement;
    }
    return false;
  }

  function shouldSkipElement(element) {
    if (!element) return true;
    const tag = String(element.tagName || '').toUpperCase();
    if (SKIP_TAGS.has(tag)) return true;
    if (element.isContentEditable) return true;
    // `className` is an SVGAnimatedString on SVG nodes, hence the String() above.
    return hasSkippedClass(element.className) || hasSkippedClass(element.id);
  }

  // The anchor Fisheye already drew. Rewriting is only right when it points
  // somewhere other than the configured Jira - an anchor that is already correct
  // (the review page title, say) is left alone so we never fight a working link.
  function resolveAnchorRewrite(anchor, jiraBaseUrl, resolveHref) {
    if (!anchor) return null;
    const rawHref = anchor.getAttribute ? anchor.getAttribute('href') : anchor.href;
    const text = String(anchor.textContent || '').trim();
    const fromHref = String(rawHref || '').match(BROWSE_HREF_RE);
    const key = isLinkableKey(text) ? normalizeKey(text) : fromHref && normalizeKey(fromHref[1]);
    if (!key || !isLinkableKey(key)) return null;

    const issueUrl = buildIssueUrl(jiraBaseUrl, key);
    if (!issueUrl) return null;

    try {
      const current = new URL(resolveHref(rawHref));
      if (current.origin === new URL(issueUrl).origin) return null;
    } catch (_) {
      // An unparseable or missing href is exactly the dead-link case.
    }
    return { key, issueUrl };
  }

  // Fisheye binds a click handler to its own issue links and to the rows of the
  // review list; that handler is what raises the "Authenticate to see this
  // issue" dialog, and it fires even after the href is corrected. Cutting the
  // event here leaves the default navigation (our href, new tab) intact.
  function blockHostHandlers(link) {
    const stop = (event) => event.stopPropagation();
    link.addEventListener('mousedown', stop);
    link.addEventListener('click', stop);
  }

  function makeLink(doc, key, issueUrl, title, text) {
    const link = doc.createElement('a');
    link.className = LINK_CLASS;
    link.href = issueUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = title ? `${title} (${key})` : key;
    link.textContent = text == null ? key : text;
    link.setAttribute(DONE_ATTR, 'text');
    // The hovercard reads the key from here. A rewritten anchor keeps its
    // original text, which on a review list row is the whole title, so the text
    // is not a reliable place to find the key again.
    link.setAttribute(KEY_ATTR, key);
    blockHostHandlers(link);
    return link;
  }

  function wrapTextNode(node, jiraBaseUrl, title) {
    const segments = splitByIssueKey(node.nodeValue);
    if (!segments.length) return 0;

    const doc = node.ownerDocument || document;
    const fragment = doc.createDocumentFragment();
    let added = 0;
    for (const segment of segments) {
      if (!segment.key) {
        fragment.appendChild(doc.createTextNode(segment.text));
        continue;
      }
      const issueUrl = buildIssueUrl(jiraBaseUrl, segment.key);
      if (!issueUrl) {
        fragment.appendChild(doc.createTextNode(segment.text));
        continue;
      }
      fragment.appendChild(makeLink(doc, segment.key, issueUrl, title));
      added += 1;
    }
    if (!added) return 0;
    node.parentNode.replaceChild(fragment, node);
    return added;
  }

  function rewriteAnchors(root, jiraBaseUrl, title) {
    const anchors = [];
    if (root.tagName === 'A') anchors.push(root);
    if (root.querySelectorAll) anchors.push(...root.querySelectorAll('a[href]'));

    let rewritten = 0;
    for (const anchor of anchors) {
      if (anchor.hasAttribute(DONE_ATTR)) continue;
      if (anchor.classList && anchor.classList.contains(LINK_CLASS)) continue;
      const rewrite = resolveAnchorRewrite(anchor, jiraBaseUrl, (href) =>
        new URL(String(href || ''), window.location.href).href
      );
      if (!rewrite || !anchor.parentNode) continue;

      // Replaced rather than edited in place. Fixing `href` on the original node
      // keeps every listener Fisheye bound to it, and keeps the class names its
      // delegated handlers match on - both of which still open the
      // "Authenticate to see this issue" dialog. A fresh node carries neither,
      // and the title attribute that held that message goes with it.
      const doc = anchor.ownerDocument || document;
      const link = makeLink(doc, rewrite.key, rewrite.issueUrl, title, anchor.textContent);
      link.setAttribute(DONE_ATTR, 'rewritten');
      anchor.parentNode.replaceChild(link, anchor);
      rewritten += 1;
    }
    return rewritten;
  }

  function collectTextNodes(root) {
    const doc = root.ownerDocument || document;
    const nodes = [];
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          return shouldSkipElement(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let node;
    while ((node = walker.nextNode()) !== null) nodes.push(node);
    return nodes;
  }

  // `root` may be the page body or a node Fisheye just inserted by ajax.
  function decorate(root, options = {}) {
    const { jiraBaseUrl, title } = options;
    if (!root || !jiraBaseUrl) return 0;

    if (root.nodeType === Node.TEXT_NODE) {
      if (!root.parentElement || hasSkippedAncestor(root)) return 0;
      return wrapTextNode(root, jiraBaseUrl, title);
    }
    if (root.nodeType !== Node.ELEMENT_NODE) return 0;
    if (hasSkippedAncestor(root)) return 0;
    // An anchor is rewritten in place; walking into it would wrap the key text a
    // second time inside the link we just fixed.
    if (root.tagName === 'A') return rewriteAnchors(root, jiraBaseUrl, title);
    if (shouldSkipElement(root)) return 0;

    let added = rewriteAnchors(root, jiraBaseUrl, title);
    // Collected up front: wrapping replaces nodes as we go, and a live walker
    // would then step into the anchors we just created.
    for (const node of collectTextNodes(root)) {
      if (!node.parentNode) continue;
      added += wrapTextNode(node, jiraBaseUrl, title);
    }
    return added;
  }

  let observer = null;
  let scheduled = null;
  let pending = [];
  let settings = null;

  function flushPending() {
    scheduled = null;
    const roots = pending;
    pending = [];
    if (!settings) return;
    for (const root of roots) {
      if (!root.isConnected) continue;
      try {
        decorate(root, settings);
      } catch (error) {
        console.warn(LOG, 'Failed to link issue keys.', error);
      }
    }
  }

  // Fisheye redraws the dashboard streams and the comment list by ajax, so the
  // observer only re-scans the nodes that arrived instead of the whole page.
  // Our own replacements land inside `.fishhook-issue-link`, which the skip list
  // rejects, so they cannot feed the observer back into a loop.
  function scheduleDecorate(records) {
    for (const record of records) {
      for (const node of record.addedNodes) pending.push(node);
    }
    if (!pending.length || scheduled !== null) return;
    scheduled = window.setTimeout(flushPending, DEBOUNCE_MS);
  }

  function start(options = {}) {
    if (!options.jiraBaseUrl) return;
    settings = { jiraBaseUrl: options.jiraBaseUrl, title: options.title || '' };
    if (document.body) decorate(document.body, settings);
    if (observer) return;
    observer = new MutationObserver(scheduleDecorate);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    settings = null;
    pending = [];
    if (scheduled !== null) window.clearTimeout(scheduled);
    scheduled = null;
  }

  window.FishHookIssueLink = {
    LINK_CLASS,
    KEY_ATTR,
    isLinkableKey,
    pickIssueKeyAtStart,
    buildIssueUrl,
    issueKeyFromJiraHref,
    splitByIssueKey,
    shouldSkipElement,
    resolveAnchorRewrite,
    decorate,
    start,
    stop,
  };
})();
