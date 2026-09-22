// Turning a Jira REST issue response into the payload the content scripts render.
//
// `parseIssueDescription` runs the HTML pipeline (sanitize -> color marks -> media
// -> ADF repairs -> table widths) and falls back to a string description or bare
// ADF when `renderedFields` has nothing usable. The rest read single fields, and
// are written against both Cloud and Server/DC shapes.
//
// Loaded by background.js via importScripts() and by test/ via require().
(function (root, factory) {
  const deps =
    typeof require === 'function' && typeof module !== 'undefined' && module.exports
      ? {
          html: require('./jira-html.js'),
          media: require('./jira-media.js'),
          restore: require('./jira-adf-restore.js'),
        }
      : {
          html: root.FishHookJiraHtml,
          media: root.FishHookJiraMedia,
          restore: root.FishHookJiraAdfRestore,
        };
  const api = factory(deps);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishHookJiraIssueParse = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : null, function (deps) {
  'use strict';

  const {
    escapeHtml,
    sanitizeHtml,
    stripHtmlToText,
    adfToPlainText,
    attachmentContentUrl,
    hasRenderableHtml,
  } = deps.html;
  const {
    walkAdfMediaNodes,
    matchMediaToAttachment,
    mediaIdHintsFromHtml,
    createMediaElementHtml,
    resolveMediaInHtml,
  } = deps.media;
  const {
    restoreColorMarks,
    restoreAdfMacroPlaceholders,
    foldFlattenedExpands,
    restoreCascadedCodeFences,
    restoreSplitCodeBlocks,
    replaceWikiMangledHtml,
    restoreAdfTableWidths,
    buildDescriptionMarkdown,
  } = deps.restore;

  // Cloud Jira custom field "On-premise TS Issue" - a single-line text field that
  // holds the linked TS issue key (e.g. `TS-49787`). The id is instance-specific;
  // on an instance without this field the REST response simply omits it and the
  // tag is not rendered.
  const TS_ISSUE_FIELD_ID = 'customfield_10353';

  function parseIssueDescription(json, jiraBaseUrl, mediaOptions = {}) {
    const parsed = parseDescriptionParts(json, jiraBaseUrl, mediaOptions);
    if (!parsed || mediaOptions.includeMarkdown !== true) return parsed;

    const description = json?.fields?.description;
    const adf = description && typeof description === 'object' ? description : null;
    // Same UUID -> attachment link the HTML pipeline uses: without it a media node
    // that only carries a UUID copies as a bare `[media]`.
    const mediaIdHints = mediaIdHintsFromHtml(json?.renderedFields?.description);
    return {
      ...parsed,
      markdown: buildDescriptionMarkdown(adf, json?.fields?.attachment, parsed.text, mediaIdHints),
    };
  }

  function parseDescriptionParts(json, jiraBaseUrl, mediaOptions = {}) {
    const attachments = json?.fields?.attachment;
    const description = json?.fields?.description;
    const adf = description && typeof description === 'object' ? description : null;

    const rendered = json?.renderedFields?.description;
    if (rendered && String(rendered).trim()) {
      // Order matters: color marks before anything reads the HTML, media before the
      // ADF repairs so restored nodes reuse the same attachment matching, and table
      // widths last so every table - including ones the repairs just built - is counted.
      const media = [adf, attachments, jiraBaseUrl, mediaOptions];
      let html = restoreColorMarks(sanitizeHtml(rendered));
      html = resolveMediaInHtml(html, ...media);
      html = restoreAdfMacroPlaceholders(html, ...media);
      html = restoreCascadedCodeFences(html, ...media);
      html = restoreSplitCodeBlocks(html, adf);
      html = replaceWikiMangledHtml(html, ...media);
      // After the re-render above, so a rebuilt document keeps the <details> it already has.
      html = foldFlattenedExpands(html, adf);
      html = restoreAdfTableWidths(html, adf);
      const text = stripHtmlToText(html);
      if (hasRenderableHtml(html, text)) return { html, text };
    }

    if (typeof description === 'string' && description.trim()) {
      const looksHtml = /<\/?[a-z][\s\S]*>/i.test(description);
      const html = looksHtml
        ? resolveMediaInHtml(
            restoreColorMarks(sanitizeHtml(description)),
            adf,
            attachments,
            jiraBaseUrl,
            mediaOptions
          )
        : `<div class="fishhook-jira-content"><p>${escapeHtml(description).replace(/\n/g, '<br>')}</p></div>`;
      return { html, text: stripHtmlToText(html) || description.trim() };
    }

    if (adf) {
      const text = adfToPlainText(adf);
      const mediaNodes = walkAdfMediaNodes(adf);
      const mediaHtml = mediaNodes
        .map((media) => {
          const attachment = matchMediaToAttachment(media, attachments);
          return attachment ? createMediaElementHtml(attachment, jiraBaseUrl, mediaOptions) : '';
        })
        .filter(Boolean)
        .join('');

      if (text || mediaHtml) {
        const bodyParts = [];
        if (text) {
          bodyParts.push(
            `<div class="fishhook-jira-content"><p>${escapeHtml(text).replace(/\n/g, '<br>')}</p></div>`
          );
        }
        if (mediaHtml) {
          bodyParts.push(`<div class="fishhook-jira-media-group">${mediaHtml}</div>`);
        }
        const html = bodyParts.join('');
        return { html, text: text || stripHtmlToText(html) };
      }
    }

    return null;
  }

  function parseIssueTitle(json) {
    return String(json?.fields?.summary || '').trim();
  }

  function projectKeyOf(json, issueKey) {
    const fromField = String(json?.fields?.project?.key || '').trim();
    if (fromField) return fromField;
    const match = /^([A-Z][A-Z0-9]+)-\d+$/.exec(String(issueKey || '').toUpperCase());
    return match ? match[1] : '';
  }

  // Cloud/Server both expose versions as [{ id, name, released, archived }].
  // The tag link mirrors the issue view: project release report filtered by version.
  function parseVersionList(list, jiraBaseUrl, projectKey) {
    if (!Array.isArray(list)) return [];
    const versions = [];
    for (const item of list) {
      const name = String(item?.name || '').trim();
      if (!name) continue;
      const id = item?.id === undefined || item?.id === null ? '' : String(item.id).trim();
      const url =
        id && projectKey
          ? `${jiraBaseUrl}/projects/${encodeURIComponent(projectKey)}/versions/${encodeURIComponent(
              id
            )}/tab/release-report-all-issues`
          : '';
      versions.push({
        name,
        url,
        released: item?.released === true,
        archived: item?.archived === true,
      });
    }
    return versions;
  }

  // The issue view renders this next to the summary; the REST field is stable
  // across Cloud/Server, unlike the AI "Improve issue" button label.
  function parseIssueType(json) {
    const issuetype = json?.fields?.issuetype;
    const name = String(issuetype?.name || '').trim();
    if (!name) return null;
    return { name, subtask: issuetype?.subtask === true };
  }

  // `statusCategory.key` is the stable machine value (`new` / `indeterminate` /
  // `done`); the name is localized per Jira instance, so only the key drives color.
  function parseIssueStatus(json) {
    const status = json?.fields?.status;
    const name = String(status?.name || '').trim();
    if (!name) return null;
    const key = String(status?.statusCategory?.key || '').trim().toLowerCase();
    const category = ['new', 'indeterminate', 'done'].includes(key) ? key : 'unknown';
    return { name, category };
  }

  // Cloud drops `name` (the username) from the user object and only Server/DC
  // still sends it, so the display name is the one field both shapes agree on.
  // An unassigned issue sends `assignee: null`, which is a real state the card
  // shows as "unassigned" rather than an empty row.
  function parseIssueAssignee(json) {
    const assignee = json?.fields?.assignee;
    if (!assignee) return null;
    const name = String(assignee.displayName || assignee.name || '').trim();
    return name ? { name } : null;
  }

  // The `attachment` field is already fetched for ADF media matching; this exposes
  // the same array to the UI so attachments that never appear inline are visible
  // too. `content` is a full URL on Cloud and a `/secure/attachment/...` path on
  // Server, so both go through `attachmentContentUrl`.
  function parseAttachmentList(json, jiraBaseUrl) {
    const list = Array.isArray(json?.fields?.attachment) ? json.fields.attachment : [];
    const attachments = [];
    for (const item of list) {
      const filename = String(item?.filename || '').trim();
      const url = attachmentContentUrl(jiraBaseUrl, item);
      if (!filename || !url) continue;
      const size = Number(item?.size);
      attachments.push({
        id: item?.id == null ? '' : String(item.id),
        filename,
        url,
        mimeType: String(item?.mimeType || '').trim(),
        size: Number.isFinite(size) && size >= 0 ? size : null,
        created: String(item?.created || '').trim(),
      });
    }
    return attachments;
  }

  // The TS issue field is free text, so it can hold a bare key, a comma/space
  // separated list, or (on other field types) an object with `value`. Only well
  // formed issue keys survive, and each one links to the issue like Jira does.
  //
  // TS issues usually live on a different Jira instance, so `tsBaseUrl` (the
  // configured TS Jira path, which may include a path prefix like `/jira`)
  // wins when it is set; otherwise the links point at the main Jira.
  function parseTsIssues(json, jiraBaseUrl, tsBaseUrl) {
    const baseUrl = String(tsBaseUrl || '').trim() || jiraBaseUrl;
    const raw = json?.fields?.[TS_ISSUE_FIELD_ID];
    const values = Array.isArray(raw) ? raw : [raw];
    const issues = [];
    const seen = new Set();
    for (const value of values) {
      const text =
        value && typeof value === 'object'
          ? String(value.value || value.name || value.key || '')
          : String(value == null ? '' : value);
      for (const token of text.split(/[\s,;/]+/)) {
        const key = token.trim().toUpperCase();
        if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key) || seen.has(key)) continue;
        seen.add(key);
        issues.push({ key, url: `${baseUrl}/browse/${encodeURIComponent(key)}` });
      }
    }
    return issues;
  }

  function parseIssueVersions(json, jiraBaseUrl, issueKey) {
    const projectKey = projectKeyOf(json, issueKey);
    return {
      fixVersions: parseVersionList(json?.fields?.fixVersions, jiraBaseUrl, projectKey),
      affectsVersions: parseVersionList(json?.fields?.versions, jiraBaseUrl, projectKey),
    };
  }

  return {
    TS_ISSUE_FIELD_ID,
    parseIssueDescription,
    parseIssueTitle,
    parseVersionList,
    parseIssueType,
    parseIssueStatus,
    parseIssueAssignee,
    parseAttachmentList,
    parseTsIssues,
    parseIssueVersions,
  };
});
