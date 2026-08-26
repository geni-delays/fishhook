// ADF -> Markdown renderer.
//
// The preview pipeline turns ADF into HTML for the screen. Pasting that HTML - or
// the flattened `adfToPlainText` output - into an AI prompt loses exactly what a
// reviewer needs: tables collapse into a run of words, code blocks lose their
// fences, list nesting disappears. This renders the same ADF tree as Markdown so
// the structure survives the trip into a prompt.
//
// Only the issue body lives here. The `# [KEY] title` header is assembled by
// `buildIssueMarkdown`, which takes its labels from the caller - `src/i18n/i18n.js`
// is a `window` IIFE the service worker cannot load.
//
// Loaded by background.js via importScripts() and by test/ via require().
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishHookAdfMarkdown = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  const SAFE_LANG_RE = /[^a-z0-9+#.-]/g;
  const IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|webp|bmp|svg|heic|heif)$/i;
  const VIDEO_EXT_RE = /\.(?:mp4|mov|m4v|webm|avi|mkv|wmv)$/i;

  function text(value) {
    return String(value == null ? '' : value);
  }

  function safeHref(raw) {
    const value = text(raw).trim();
    if (!value) return '';
    if (/^(?:https?:|mailto:|tel:|\/)/i.test(value)) return value;
    return '';
  }

  // ADF omits colspan/rowspan when they are 1; treat anything unusable as 1 too.
  function spanCount(value) {
    const span = Number(value);
    return Number.isFinite(span) && span > 1 ? Math.floor(span) : 1;
  }

  function blockChildren(node, options, depth) {
    if (!Array.isArray(node?.content)) return [];
    return node.content
      .map((child) => renderBlock(child, options, depth))
      .filter((part) => text(part).trim() !== '');
  }

  function joinBlocks(parts) {
    return parts.join('\n\n');
  }

  // `- ` on the first line, matching indentation on every wrapped line, so nested
  // blocks stay inside their list item.
  function indentBlock(body, firstPrefix, pad) {
    return body
      .split('\n')
      .map((line, index) => {
        if (index === 0) return `${firstPrefix}${line}`;
        return line ? `${pad}${line}` : '';
      })
      .join('\n');
  }

  function quoteBlock(body) {
    return body
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n');
  }

  function applyMark(value, mark) {
    const type = mark?.type;
    const attrs = mark?.attrs || {};

    switch (type) {
      case 'strong':
        return `**${value}**`;
      case 'em':
        return `*${value}*`;
      case 'code':
        return `\`${value}\``;
      case 'strike':
        return `~~${value}~~`;
      case 'link': {
        const href = safeHref(attrs.href);
        return href ? `[${value}](${href})` : value;
      }
      // Underline, colour and sub/sup have no Markdown spelling worth the noise.
      default:
        return value;
    }
  }

  function renderText(node) {
    const value = text(node.text);
    if (!value.trim()) return value;
    if (!Array.isArray(node.marks) || !node.marks.length) return value;
    return node.marks.reduce((acc, mark) => applyMark(acc, mark), value);
  }

  function renderInline(node, options) {
    if (!node || typeof node !== 'object') return '';

    switch (node.type) {
      case 'text':
        return renderText(node);
      case 'hardBreak':
        return '\n';
      case 'media':
      case 'mediaInline':
        return renderMedia(node, options);
      case 'inlineCard':
      case 'blockCard':
      case 'embedCard': {
        const href = safeHref(node.attrs?.url);
        return href ? `<${href}>` : '';
      }
      case 'mention': {
        const name = text(node.attrs?.text).replace(/^@/, '').trim();
        return name ? `@${name}` : '';
      }
      case 'emoji':
        return text(node.attrs?.text || node.attrs?.shortName);
      case 'status': {
        const label = text(node.attrs?.text).trim();
        return label ? `[${label}]` : '';
      }
      case 'date':
        return text(node.attrs?.text);
      default:
        return inlineChildren(node, options);
    }
  }

  function inlineChildren(node, options) {
    if (!Array.isArray(node?.content)) return '';
    return node.content.map((child) => renderInline(child, options)).join('');
  }

  // Attachment names come from the caller: background matches the media node
  // against `fields.attachment`, tests pass a stub.
  function renderMedia(node, options) {
    const info = (options && typeof options.resolveMedia === 'function' && options.resolveMedia(node)) || null;
    const name = text(info?.filename || node.attrs?.alt).trim();
    const mimeType = text(info?.mimeType || node.attrs?.__fileMimeType).toLowerCase();

    const isImage = mimeType ? mimeType.startsWith('image/') : IMAGE_EXT_RE.test(name);
    const isVideo = mimeType ? mimeType.startsWith('video/') : VIDEO_EXT_RE.test(name);

    if (!name) return '[media]';
    if (isImage) return `![${name}](${name})`;
    if (isVideo) return `[video: ${name}]`;
    return `[media: ${name}]`;
  }

  function renderCodeBlock(node) {
    const body = Array.isArray(node.content)
      ? node.content.map((child) => text(child?.text)).join('')
      : '';
    const lang = text(node.attrs?.language).toLowerCase().replace(SAFE_LANG_RE, '');
    // A body that already contains ``` would close the fence early.
    const fence = body.includes('```') ? '````' : '```';
    return `${fence}${lang}\n${body}\n${fence}`;
  }

  function renderList(node, options, depth, ordered) {
    const items = Array.isArray(node.content) ? node.content : [];
    const start = Number(node.attrs?.order);
    let index = Number.isFinite(start) && start > 0 ? Math.floor(start) : 1;

    const lines = items
      .filter((item) => item && (item.type === 'listItem' || item.type === 'taskItem'))
      .map((item) => {
        const body = joinBlocks(blockChildren(item, options, depth + 1)) || '';
        const marker = ordered ? `${index++}. ` : '- ';
        return indentBlock(body, marker, ' '.repeat(marker.length));
      });

    return lines.join('\n');
  }

  function renderTaskList(node, options, depth) {
    const items = Array.isArray(node.content) ? node.content : [];
    return items
      .filter((item) => item?.type === 'taskItem')
      .map((item) => {
        const body = joinBlocks(blockChildren(item, options, depth + 1)) || inlineChildren(item, options);
        const box = text(item.attrs?.state).toUpperCase() === 'DONE' ? '- [x] ' : '- [ ] ';
        return indentBlock(body, box, ' '.repeat(box.length));
      })
      .join('\n');
  }

  function renderCellContent(node, options) {
    const body = joinBlocks(blockChildren(node, options, 0));
    // A GFM cell is one line: keep the line breaks as <br> instead of losing them.
    return body.replace(/\n+/g, '<br>').replace(/\|/g, '\\|').trim();
  }

  // Markdown has no rowspan/colspan, so a merged cell is expanded across every
  // grid position it covers. Repeating the text keeps each row readable on its
  // own; leaving the covered cells blank would silently drop the label.
  function buildTableGrid(node, options) {
    const rows = (Array.isArray(node.content) ? node.content : []).filter(
      (row) => row?.type === 'tableRow'
    );
    const grid = [];
    const taken = [];

    rows.forEach((row, rowIndex) => {
      const cells = (Array.isArray(row.content) ? row.content : []).filter(
        (cell) => cell?.type === 'tableCell' || cell?.type === 'tableHeader'
      );
      let column = 0;

      cells.forEach((cell) => {
        while (taken[rowIndex] && taken[rowIndex][column]) column += 1;
        const colspan = spanCount(cell.attrs?.colspan);
        const rowspan = spanCount(cell.attrs?.rowspan);
        const value = renderCellContent(cell, options);

        for (let dr = 0; dr < rowspan; dr += 1) {
          for (let dc = 0; dc < colspan; dc += 1) {
            const r = rowIndex + dr;
            const c = column + dc;
            if (!grid[r]) grid[r] = [];
            if (!taken[r]) taken[r] = [];
            grid[r][c] = value;
            taken[r][c] = true;
          }
        }
        column += colspan;
      });
    });

    return grid;
  }

  function renderTable(node, options) {
    const grid = buildTableGrid(node, options);
    if (!grid.length) return '';

    const width = grid.reduce((max, row) => Math.max(max, row.length), 0);
    if (!width) return '';

    const line = (row) =>
      `| ${Array.from({ length: width }, (_, index) => text(row?.[index])).join(' | ')} |`;

    // GFM needs a header row even when the ADF table has no tableHeader cells.
    const out = [line(grid[0]), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`];
    grid.slice(1).forEach((row) => out.push(line(row)));
    return out.join('\n');
  }

  function renderBlock(node, options, depth = 0) {
    if (!node || typeof node !== 'object') return '';

    switch (node.type) {
      case 'doc':
        return joinBlocks(blockChildren(node, options, depth));
      case 'paragraph':
        return inlineChildren(node, options).trim();
      case 'heading': {
        const level = Math.min(6, Math.max(1, Number(node.attrs?.level) || 1));
        const body = inlineChildren(node, options).trim();
        return body ? `${'#'.repeat(level)} ${body}` : '';
      }
      case 'bulletList':
        return renderList(node, options, depth, false);
      case 'orderedList':
        return renderList(node, options, depth, true);
      case 'taskList':
        return renderTaskList(node, options, depth);
      case 'listItem':
      case 'taskItem':
        return joinBlocks(blockChildren(node, options, depth));
      case 'blockquote':
        return quoteBlock(joinBlocks(blockChildren(node, options, depth)));
      case 'rule':
        return '---';
      case 'codeBlock':
        return renderCodeBlock(node);
      case 'panel': {
        const kind = text(node.attrs?.panelType || 'info')
          .toUpperCase()
          .replace(/[^A-Z]/g, '');
        const body = joinBlocks(blockChildren(node, options, depth));
        return quoteBlock(body ? `**${kind || 'INFO'}**\n\n${body}` : `**${kind || 'INFO'}**`);
      }
      case 'table':
        return renderTable(node, options);
      case 'mediaSingle':
      case 'mediaGroup':
        return inlineChildren(node, options).trim();
      case 'media':
      case 'mediaInline':
        return renderMedia(node, options);
      case 'expand':
      case 'nestedExpand': {
        const title = text(node.attrs?.title).trim();
        const body = joinBlocks(blockChildren(node, options, depth));
        return [title ? `**${title}**` : '', body].filter(Boolean).join('\n\n');
      }
      case 'layoutSection':
      case 'layoutColumn':
        return joinBlocks(blockChildren(node, options, depth));
      case 'text':
      case 'hardBreak':
      case 'inlineCard':
      case 'blockCard':
      case 'embedCard':
      case 'mention':
      case 'emoji':
      case 'status':
      case 'date':
        return renderInline(node, options);
      default:
        // Unknown node: keep the content rather than dropping it silently.
        return joinBlocks(blockChildren(node, options, depth));
    }
  }

  function renderAdfToMarkdown(adf, options = {}) {
    if (!adf || typeof adf !== 'object') return '';
    return renderBlock(adf, options, 0).replace(/\n{3,}/g, '\n\n').trim();
  }

  function versionNames(list) {
    if (!Array.isArray(list)) return '';
    return list
      .map((item) => text(item?.name).trim())
      .filter(Boolean)
      .join(', ');
  }

  // The header an AI prompt actually needs: which issue, where it lives, what
  // state it is in. Attachment lists are deliberately left out.
  function buildIssueMarkdown(data = {}, labels = {}) {
    const issueKey = text(data.issueKey).trim();
    const issueTitle = text(data.issueTitle).trim();
    const heading =
      issueKey && issueTitle ? `[${issueKey}] ${issueTitle}` : issueTitle || issueKey;

    const head = [];
    if (heading) head.push(`# ${heading}`);
    const issueUrl = text(data.issueUrl).trim();
    if (issueUrl) head.push(issueUrl);

    const meta = [];
    const issueType = text(data.issueType?.name).trim();
    if (issueType) meta.push(`${labels.issueType || 'Type'}: ${issueType}`);
    const status = text(data.status?.name).trim();
    if (status) meta.push(`${labels.status || 'Status'}: ${status}`);
    const fixVersions = versionNames(data.fixVersions);
    if (fixVersions) meta.push(`${labels.fixVersions || 'Fix versions'}: ${fixVersions}`);
    const affectsVersions = versionNames(data.affectsVersions);
    if (affectsVersions) {
      meta.push(`${labels.affectsVersions || 'Affects versions'}: ${affectsVersions}`);
    }
    const tsIssues = (Array.isArray(data.tsIssues) ? data.tsIssues : [])
      .map((issue) => text(issue?.key).trim())
      .filter(Boolean)
      .join(', ');
    if (tsIssues) meta.push(`${labels.tsIssue || 'TS issue'}: ${tsIssues}`);
    if (meta.length) head.push(meta.join(' · '));

    const body = text(data.markdown || data.body).trim() || text(labels.noDescription).trim();
    if (!head.length) return body ? `${body}\n` : '';
    return `${head.join('\n')}\n\n---\n\n${body}\n`;
  }

  return {
    renderAdfToMarkdown,
    buildIssueMarkdown,
  };
});
