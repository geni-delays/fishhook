// Repairs applied to Jira's `renderedFields.description` using the raw ADF.
//
// Cloud renders ADF by converting it to wiki markup first, and it loses material
// on the way: merged-cell tables become an `<!-- ADF macro -->` comment, a code
// block ending in `\` swallows its fence and cascades, column widths are dropped,
// and body text that looks like markup can mangle the rest of the document. Each
// function here re-renders the affected part from `fields.description`.
//
// The heavy lifting lives in src/adf-html.js and src/adf-markdown.js; this module
// is the seam that hands them attachment-aware media rendering.
//
// Loaded by background.js via importScripts() and by test/ via require().
(function (root, factory) {
  const deps =
    typeof require === 'function' && typeof module !== 'undefined' && module.exports
      ? {
          media: require('./jira-media.js'),
          adfHtml: require('./adf-html.js'),
          adfMarkdown: require('./adf-markdown.js'),
        }
      : {
          media: root.FishHookJiraMedia,
          adfHtml: root.FishHookAdfHtml,
          adfMarkdown: root.FishHookAdfMarkdown,
        };
  const api = factory(deps);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishHookJiraAdfRestore = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : null, function (deps) {
  'use strict';

  const {
    matchMediaToAttachment,
    mediaIdHintsFromHtml,
    normalizeAdfMediaNode,
    createMediaElementHtml,
  } = deps.media;
  const adfHtml = deps.adfHtml;
  const adfMarkdown = deps.adfMarkdown;

  // Jira Cloud drops nodes it cannot convert to HTML and leaves
  // `<!-- ADF macro (type = 'table') -->` behind. Tables with merged cells always
  // take that path, so rebuild them from the raw ADF and splice them back in.
  // `mediaIdHints` comes from the rendered HTML this rebuild is replacing - it is what
  // links an ADF media UUID to an attachment when the node carries no filename.
  function adfRenderOptions(attachments, jiraBaseUrl, mediaOptions = {}, mediaIdHints) {
    return {
      renderMedia(node) {
        if (!node?.attrs?.id) return '';
        const attachment = matchMediaToAttachment(
          normalizeAdfMediaNode(node),
          attachments,
          mediaIdHints
        );
        if (!attachment) return '';
        return createMediaElementHtml(attachment, jiraBaseUrl, mediaOptions);
      },
    };
  }

  function restoreAdfMacroPlaceholders(html, adf, attachments, jiraBaseUrl, mediaOptions = {}) {
    const fill = adfHtml?.fillAdfMacroPlaceholders;
    if (!fill || !adf) return html;

    const hints = mediaIdHintsFromHtml(html);
    const options = adfRenderOptions(attachments, jiraBaseUrl, mediaOptions, hints);
    return fill(html, adf, options);
  }

  // Unlike a table, an `expand` normally survives the HTML conversion - but only as a
  // bold title paragraph with its body spilled out after it, so the fold is lost.
  // Wrap those back into <details> so they match Jira's own collapsed rendering.
  function foldFlattenedExpands(html, adf) {
    const fold = adfHtml?.foldFlattenedExpands;
    if (!fold || !adf) return html;
    return fold(html, adf);
  }

  // Jira's HTML converter strips `colwidth` from every table it manages to convert, so
  // the preview loses the author's column ratios. Put them back from the raw ADF. Runs
  // last so tables rebuilt by the repairs above are already in place and get counted.
  function restoreAdfTableWidths(html, adf) {
    const apply = adfHtml?.applyAdfTableWidths;
    if (!apply || !adf) return html;
    return apply(html, adf);
  }

  // A code block ending in `\` swallows its closing `{noformat}`, and every fence
  // after it pairs off by one - prose inside code panels, code inside paragraphs,
  // tables reduced to raw `||...||`. Re-render the document tail from the ADF.
  function restoreCascadedCodeFences(html, adf, attachments, jiraBaseUrl, mediaOptions = {}) {
    const repair = adfHtml?.repairCascadedCodeFences;
    if (!repair || !adf) return html;
    const hints = mediaIdHintsFromHtml(html);
    const options = adfRenderOptions(attachments, jiraBaseUrl, mediaOptions, hints);
    return repair(html, adf, options);
  }

  // A code block nested in a list comes back from Jira as an empty code panel plus a
  // paragraph holding the code and a leftover `{noformat}` fence. Put the code back
  // where it belongs, using the raw ADF (the paragraph loses a trailing `\`).
  function restoreSplitCodeBlocks(html, adf) {
    const repair = adfHtml?.repairSplitCodeBlocks;
    if (!repair || !adf) return html;
    return repair(html, adf);
  }

  // Cloud Jira renders ADF by converting it to wiki markup first, and body text that
  // looks like markup (`{index}` in inline code, `*굵게*` closed right before a Korean
  // character, `[^a-z0-9_-]`) breaks that conversion for the rest of the document -
  // headings, rules, lists and tables come back as literal `h4.` / `----` / `||a||b||`
  // text. Targeted repairs cannot help because the structure is already lost, so when
  // the damage is detected we drop the rendered HTML and draw everything from the ADF.
  function replaceWikiMangledHtml(html, adf, attachments, jiraBaseUrl, mediaOptions = {}) {
    const isDamaged = adfHtml?.hasWikiMarkupDamage;
    const render = adfHtml?.renderAdfNodeToHtml;
    if (!isDamaged || !render || !adf) return html;
    if (!isDamaged(html, adf)) return html;

    const hints = mediaIdHintsFromHtml(html);
    const rebuilt = render(adf, adfRenderOptions(attachments, jiraBaseUrl, mediaOptions, hints));
    // A doc the renderer cannot turn into anything is worse than mangled markup.
    return rebuilt && rebuilt.trim() ? rebuilt : html;
  }

  // Jira Cloud paints text/background color marks from its own stylesheet, which the
  // Fisheye page never loads. Turn those marks into real inline declarations before
  // anything else looks at the HTML.
  function restoreColorMarks(html) {
    const normalize = adfHtml?.normalizeColorMarks;
    return normalize ? normalize(html) : html;
  }

  // Markdown for the clipboard, not the screen: the AI prompt needs the table and
  // code-block structure the HTML pipeline paints with CSS. Only the body is built
  // here - the `# [KEY] title` header needs i18n labels the service worker cannot
  // load, so the popup assembles it.
  function buildDescriptionMarkdown(adf, attachments, fallbackText, mediaIdHints) {
    const render = adfMarkdown?.renderAdfToMarkdown;
    if (render && adf) {
      const markdown = render(adf, {
        resolveMedia: (node) =>
          node?.attrs?.id
            ? matchMediaToAttachment(normalizeAdfMediaNode(node), attachments, mediaIdHints)
            : null,
      });
      if (markdown.trim()) return markdown;
    }
    // Jira Server sends wiki markup or plain HTML instead of ADF; the flattened
    // text is all there is to fall back on.
    return String(fallbackText || '').trim();
  }

  return {
    adfRenderOptions,
    restoreAdfMacroPlaceholders,
    foldFlattenedExpands,
    restoreAdfTableWidths,
    restoreCascadedCodeFences,
    restoreSplitCodeBlocks,
    replaceWikiMangledHtml,
    restoreColorMarks,
    buildDescriptionMarkdown,
  };
});
