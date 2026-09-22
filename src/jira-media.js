// Matching Jira media to attachments, and rewriting the rendered HTML so every
// image/video points at the full-size file.
//
// Three shapes have to be handled: the REST thumbnail URL (wiki markup and
// legacy attachments), the Media Services card Cloud's editor emits, and the
// "Unable to embed resource:" sentence Jira writes when its own converter gives
// up. Matching order is documented in docs/jira-media-handling.md - when the
// signal is ambiguous we fall back to a placeholder rather than guess and show
// the wrong screenshot.
//
// Loaded by background.js via importScripts() and by test/ via require().
(function (root, factory) {
  const deps =
    typeof require === 'function' && typeof module !== 'undefined' && module.exports
      ? { html: require('./jira-html.js') }
      : { html: root.FishHookJiraHtml };
  const api = factory(deps);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishHookJiraMedia = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : null, function (deps) {
  'use strict';

  const {
    escapeHtml,
    unescapeHtmlText,
    attachmentContentUrl,
    getTagAttr,
    setTagAttr,
  } = deps.html;

  function normalizeAdfMediaNode(node) {
    return {
      id: String(node.attrs.id),
      alt: String(node.attrs.alt || '').trim(),
      collection: String(node.attrs.collection || '').trim(),
      mediaType: String(node.attrs.type || 'file').trim(),
      url: String(node.attrs.url || '').trim(),
    };
  }

  function walkAdfMediaNodes(node, out = []) {
    if (!node || typeof node !== 'object') return out;
    if (node.type === 'media' && node.attrs?.id) {
      out.push(normalizeAdfMediaNode(node));
    }
    if (Array.isArray(node.content)) {
      node.content.forEach((child) => walkAdfMediaNodes(child, out));
    }
    return out;
  }

  const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  // Jira Cloud stores colliding uploads as "name (<media uuid>).png" while the ADF
  // media node keeps the clean `alt`. Strip that suffix before comparing names.
  const UUID_FILENAME_SUFFIX_RE = new RegExp(
    `\\s*\\(\\s*${UUID_RE.source}\\s*\\)\\s*(?=\\.[^.]+$|$)`,
    'i'
  );

  function normalizeAttachmentName(name) {
    return String(name || '')
      .replace(UUID_FILENAME_SUFFIX_RE, '')
      .trim();
  }

  // Jira stores the upload under a filesystem-safe name (`추가:수정.png` becomes
  // `추가_수정.png`) while the ADF media node keeps the original in `alt`. Neither
  // name is wrong, so compare them with every unsafe character folded to `_`.
  const UNSAFE_FILENAME_CHARS_RE = /[\\/:*?"<>|]/g;

  function sanitizeAttachmentName(name) {
    return normalizeAttachmentName(name).replace(UNSAFE_FILENAME_CHARS_RE, '_');
  }

  // Exact filename first, then names compared with the UUID suffix stripped, then
  // with unsafe characters folded — but the relaxed passes only count when exactly
  // one candidate remains: guessing between duplicates would show the wrong
  // screenshot.
  function findAttachmentByFilename(name, attachments) {
    const list = Array.isArray(attachments) ? attachments : [];
    const raw = String(name || '').trim();
    if (!raw || !list.length) return null;

    const exact = list.find((item) => String(item.filename || '') === raw);
    if (exact) return exact;

    const wanted = normalizeAttachmentName(raw);
    if (!wanted) return null;
    const candidates = list.filter((item) => normalizeAttachmentName(item.filename) === wanted);
    if (candidates.length === 1) return candidates[0];
    if (candidates.length) return null;

    const folded = sanitizeAttachmentName(raw);
    if (!folded || folded === wanted) return null;
    const loose = list.filter((item) => sanitizeAttachmentName(item.filename) === folded);
    return loose.length === 1 ? loose[0] : null;
  }

  // Cloud's rendered HTML is the only place that ties a Media Services UUID to an
  // attachment id: `<img src=".../attachment/thumbnail/323761" data-media-services-id="0a17...">`.
  // The ADF `media` node for that same image carries the UUID and nothing else - no
  // `alt`, no `collection: "attachment"` - so once the rendered HTML is dropped and the
  // document redrawn from ADF (`replaceWikiMangledHtml`), no rule below can name the
  // file and every image turns into `[media: <uuid>]`. Harvest the pairs before the
  // HTML that holds them is thrown away.
  const MEDIA_SERVICES_IMG_RE = /<img\b[^>]*\bdata-media-services-id=[^>]*>/gi;
  const ATTACHMENT_ID_IN_URL_RE =
    /\/(?:rest\/api\/(?:3|2|latest)\/attachment\/(?:thumbnail|content)|secure\/thumbnails?|secure\/attachment)\/(\d+)/i;

  function mediaIdHintsFromHtml(html) {
    const hints = new Map();
    const source = String(html || '');
    if (!source.includes('data-media-services-id')) return hints;

    for (const tag of source.match(MEDIA_SERVICES_IMG_RE) || []) {
      const mediaId = getTagAttr(tag, 'data-media-services-id').trim();
      if (!mediaId || hints.has(mediaId)) continue;
      const byUrl = ATTACHMENT_ID_IN_URL_RE.exec(getTagAttr(tag, 'src'));
      const filename = unescapeHtmlText(getTagAttr(tag, 'data-attachment-name')).trim();
      if (!byUrl && !filename) continue;
      hints.set(mediaId, { attachmentId: byUrl ? byUrl[1] : '', filename });
    }
    return hints;
  }

  function matchMediaToAttachment(media, attachments, mediaIdHints) {
    const list = Array.isArray(attachments) ? attachments : [];
    if (!media || !list.length) return null;

    // Jira already told us which attachment this UUID is, in the HTML it rendered
    // for this very document. Trust that over any name comparison below.
    const hint = media.id ? mediaIdHints?.get?.(String(media.id)) : null;
    if (hint) {
      const byHintId =
        hint.attachmentId && list.find((item) => String(item.id) === String(hint.attachmentId));
      if (byHintId) return byHintId;
      const byHintName = hint.filename ? findAttachmentByFilename(hint.filename, list) : null;
      if (byHintName) return byHintName;
    }

    if (media.collection === 'attachment' && media.id) {
      const byCollectionId = list.find((item) => String(item.id) === String(media.id));
      if (byCollectionId) return byCollectionId;
    }

    if (media.url) {
      const match = String(media.url).match(/\/attachment\/content\/(\d+)/i);
      if (match) {
        const byUrlId = list.find((item) => String(item.id) === match[1]);
        if (byUrlId) return byUrlId;
      }
    }

    // The media UUID embedded in the filename is a stronger signal than the name
    // itself, because that suffix only exists to disambiguate duplicate names.
    if (media.id && UUID_RE.test(String(media.id))) {
      const byTaggedFilename = list.find((item) =>
        String(item.filename || '').includes(String(media.id))
      );
      if (byTaggedFilename) return byTaggedFilename;
    }

    if (media.alt) {
      const byFilename = findAttachmentByFilename(media.alt, list);
      if (byFilename) return byFilename;
    }

    if (media.id) {
      const byId = list.find((item) => String(item.id) === String(media.id));
      if (byId) return byId;
    }

    return null;
  }

  function createVideoPlaceholderHtml() {
    return '<span class="fishhook-media-placeholder fishhook-video-placeholder">[VIDEO]</span>';
  }

  function createMediaElementHtml(attachment, jiraBaseUrl, mediaOptions = {}) {
    const url = attachmentContentUrl(jiraBaseUrl, attachment);
    if (!url) return '';

    const mime = String(attachment.mimeType || '').toLowerCase();
    const title = escapeHtml(attachment.filename || 'attachment');
    const urlAttr = escapeHtml(url);
    const includeVideo = mediaOptions.includeVideo !== false;

    if (mime.startsWith('video/')) {
      if (!includeVideo) return createVideoPlaceholderHtml();
      return (
        `<video controls preload="metadata" playsinline class="fishhook-jira-media fishhook-jira-video"` +
        ` data-fishhook-media-url="${urlAttr}" title="${title}"></video>`
      );
    }
    if (mime.startsWith('image/')) {
      return (
        `<img class="fishhook-jira-media fishhook-jira-image" alt="${title}"` +
        ` src="${urlAttr}" data-fishhook-media-url="${urlAttr}" />`
      );
    }
    return (
      `<a class="fishhook-jira-media fishhook-jira-file" href="${urlAttr}"` +
      ` data-fishhook-media-url="${urlAttr}" target="_blank" rel="noopener noreferrer">${title}</a>`
    );
  }

  function absolutizeAttachmentUrls(html, jiraBaseUrl) {
    return String(html || '').replace(
      /(\s(?:src|href)=["'])(\/(?:rest\/api\/(?:3|2|latest)\/attachment\/content|secure\/attachment)\/[^"']+)(["'])/gi,
      (_, prefix, path, suffix) => `${prefix}${jiraBaseUrl}${path}${suffix}`
    );
  }

  function tagMediaElementsForHydration(html, mediaOptions = {}) {
    const includeVideo = mediaOptions.includeVideo !== false;
    return String(html || '').replace(/<(video|img)\b([^>]*)>/gi, (match, tag, attrs) => {
      if (tag.toLowerCase() === 'video' && !includeVideo) return match;
      if (/\bdata-fishhook-media-url=/i.test(attrs)) return match;
      const srcMatch = attrs.match(/\ssrc=["']([^"']+)["']/i);
      if (!srcMatch) return match;
      const url = srcMatch[1];
      if (!/\/attachment\/content\//i.test(url)) return match;
      return `<${tag}${attrs} data-fishhook-media-url="${url}">`;
    });
  }

  // Point an existing <img> at the full-size attachment and give it the same
  // classes/hooks the ADF path produces, so lightbox and CSS treat it alike.
  function markAsFishhookImage(tag, url) {
    const urlAttr = escapeHtml(url);
    let out = setTagAttr(tag, 'src', urlAttr);
    // srcset would keep serving the thumbnail Jira picked, and the width/height it
    // sized for the thumbnail would keep the full image rendering small.
    out = out.replace(/\ssrcset\s*=\s*(["'])[\s\S]*?\1/gi, '');
    out = out.replace(/\s(?:width|height)\s*=\s*(["'])[\s\S]*?\1/gi, '');
    out = out.replace(/\s(?:width|height)\s*=\s*[^\s"'>]+/gi, '');
    const style = getTagAttr(out, 'style');
    if (style) {
      const kept = style
        .split(';')
        .filter((decl) => decl.trim() && !/^\s*(?:width|height|max-width|max-height)\s*:/i.test(decl))
        .join(';');
      out = kept ? setTagAttr(out, 'style', kept) : out.replace(/\sstyle\s*=\s*(["'])[\s\S]*?\1/i, '');
    }
    const classes = new Set(getTagAttr(out, 'class').split(/\s+/).filter(Boolean));
    classes.add('fishhook-jira-media');
    classes.add('fishhook-jira-image');
    out = setTagAttr(out, 'class', Array.from(classes).join(' '));
    return setTagAttr(out, 'data-fishhook-media-url', urlAttr);
  }

  function thumbnailAttachmentId(url) {
    const value = String(url || '');
    const rest = value.match(/\/rest\/api\/(?:3|2|latest)\/attachment\/thumbnail\/(\d+)/i);
    if (rest) return rest[1];
    const secure = value.match(/\/secure\/thumbnails?\/(\d+)/i);
    return secure ? secure[1] : null;
  }

  // Jira renders inline images as `/attachment/thumbnail/{id}` (a ~200px crop).
  // The same id serves the original at `/attachment/content/{id}`, so swap it.
  function upgradeThumbnailUrlsInHtml(html, attachments, jiraBaseUrl) {
    const list = Array.isArray(attachments) ? attachments : [];
    return String(html || '').replace(/<img\b[^>]*>/gi, (tag) => {
      const src = getTagAttr(tag, 'src');
      if (!src) return tag;
      if (!src.startsWith('/') && !src.startsWith(jiraBaseUrl)) return tag;
      const id = thumbnailAttachmentId(src);
      if (!id) return tag;

      const attachment =
        list.find((item) => String(item.id) === id) ||
        findAttachmentByFilename(
          getTagAttr(tag, 'data-attachment-name') || getTagAttr(tag, 'alt') || getTagAttr(tag, 'title'),
          list
        );

      if (attachment) {
        const url = attachmentContentUrl(jiraBaseUrl, attachment);
        return url ? markAsFishhookImage(tag, url) : tag;
      }
      // No attachment list to confirm against (fields.attachment missing): the id
      // in the thumbnail path is the attachment id, so the swap still holds.
      if (list.length) return tag;
      return markAsFishhookImage(tag, `${jiraBaseUrl}/rest/api/3/attachment/content/${id}`);
    });
  }

  const MEDIA_CARD_OPEN_RE = /<div\b[^>]*\bdata-node-type=["']media["'][^>]*>/gi;
  const DIV_TAG_RE = /<div\b[^>]*>|<\/div\s*>/gi;

  // Returns the index just past the </div> that closes the card opened at `from`.
  function findMediaCardEnd(html, from) {
    DIV_TAG_RE.lastIndex = from;
    let depth = 1;
    let match = DIV_TAG_RE.exec(html);
    while (match) {
      depth += match[0].startsWith('</') ? -1 : 1;
      if (depth === 0) return DIV_TAG_RE.lastIndex;
      match = DIV_TAG_RE.exec(html);
    }
    return -1;
  }

  function mediaCardDescriptor(openTag) {
    const id = getTagAttr(openTag, 'data-id').trim();
    if (!id) return null;
    const fileName = getTagAttr(openTag, 'data-file-name').trim();
    return {
      id,
      alt: getTagAttr(openTag, 'data-alt').trim() || fileName,
      collection: getTagAttr(openTag, 'data-collection').trim(),
      mediaType: getTagAttr(openTag, 'data-type').trim() || 'file',
      mimeType: getTagAttr(openTag, 'data-file-mime-type').trim().toLowerCase(),
      fileName,
    };
  }

  // The card thumbnail is a fixed 156x125 crop. Media Services has no public
  // download API, so when the attachment lookup fails, reuse the card's own token
  // and ask the CDN for a full-fit render instead.
  function upgradeMediaCdnUrl(src) {
    const raw = String(src || '').replace(/&amp;/gi, '&');
    try {
      const url = new URL(raw);
      if (!/(^|\.)media-cdn\.atlassian\.com$/i.test(url.hostname)) return '';
      url.searchParams.set('mode', 'full-fit');
      url.searchParams.set('width', '1600');
      url.searchParams.set('height', '1600');
      return url.toString().replace(/&/g, '&amp;');
    } catch (_) {
      return '';
    }
  }

  // The ADF node and the card describe the same file, and each carries fields the
  // other may be missing - a video's ADF `media` node usually has no `alt`, while
  // the card always names the file in `data-file-name`. Taking the ADF node whole
  // threw that filename away and left a `[media: ...]` placeholder next to a
  // perfectly matchable attachment, so merge instead of choosing.
  function mergeCardWithAdfMedia(card, adfMedia) {
    if (!adfMedia) {
      return {
        id: card.id,
        alt: card.alt,
        collection: card.collection,
        mediaType: card.mediaType,
      };
    }
    return {
      ...adfMedia,
      alt: adfMedia.alt || card.alt || '',
      collection: adfMedia.collection || card.collection || '',
      mediaType: adfMedia.mediaType || card.mediaType || 'file',
    };
  }

  function renderMediaCardHtml(card, block, mediaById, attachments, jiraBaseUrl, mediaOptions) {
    const media = mergeCardWithAdfMedia(card, mediaById.get(card.id));
    const attachment = matchMediaToAttachment(media, attachments);
    if (attachment) return createMediaElementHtml(attachment, jiraBaseUrl, mediaOptions);

    const label = escapeHtml(card.fileName || card.alt || card.id);
    if (card.mimeType.startsWith('video/')) {
      return mediaOptions.includeVideo === false
        ? createVideoPlaceholderHtml()
        : `<span class="fishhook-media-placeholder">[media: ${label}]</span>`;
    }

    const cardImg = block.match(/<img\b[^>]*>/i);
    const upgraded = cardImg ? upgradeMediaCdnUrl(getTagAttr(cardImg[0], 'src')) : '';
    if (upgraded) {
      return (
        `<img class="fishhook-jira-media fishhook-jira-image" alt="${label}"` +
        ` src="${upgraded}" />`
      );
    }
    return `<span class="fishhook-media-placeholder">[media: ${label}]</span>`;
  }

  // Inside a table cell (and other spots its converter gives up on) Jira does not
  // emit an error span or a media card for an attachment - it writes the failure as
  // plain prose: `Unable to embed resource: clip.mp4 of type video/mp4`. Nothing
  // else in this pipeline matches that shape, so the sentence survives into the
  // panel while the attachment list happily shows the same file.
  const UNEMBEDDABLE_RESOURCE_RE =
    /Unable to embed resource:\s*([^<>]+?)\s+of type\s+([\w.+-]+\/[\w.+-]+)/gi;

  // Jira usually wraps that sentence in its generic error span. Replacing only the
  // text leaves `<span class="error"><video></video></span>`, and the renderer's
  // span.error cleanup then reads the span's (now empty) textContent and swaps the
  // whole thing for the literal word `media` - taking the player with it.
  const UNEMBEDDABLE_SPAN_RE =
    /<span\s+class="error"\s*>\s*Unable to embed resource:\s*([^<>]+?)\s+of type\s+([\w.+-]+\/[\w.+-]+)\s*<\/span>/gi;

  function unembeddableResourceHtml(rawName, mime, attachments, jiraBaseUrl, mediaOptions) {
    const filename = unescapeHtmlText(rawName).trim();
    const attachment = findAttachmentByFilename(filename, attachments);
    if (attachment) {
      const media = createMediaElementHtml(attachment, jiraBaseUrl, mediaOptions);
      if (media) return media;
    }

    if (String(mime).toLowerCase().startsWith('video/') && mediaOptions.includeVideo === false) {
      return createVideoPlaceholderHtml();
    }
    return `<span class="fishhook-media-placeholder">[media: ${escapeHtml(filename || mime)}]</span>`;
  }

  function replaceUnembeddableResources(html, attachments, jiraBaseUrl, mediaOptions = {}) {
    const out = String(html || '');
    if (!/Unable to embed resource:/i.test(out)) return out;

    // Wrapped form first, so the error span goes away with the sentence it holds.
    return out
      .replace(UNEMBEDDABLE_SPAN_RE, (match, rawName, mime) =>
        unembeddableResourceHtml(rawName, mime, attachments, jiraBaseUrl, mediaOptions) || match
      )
      .replace(UNEMBEDDABLE_RESOURCE_RE, (match, rawName, mime) =>
        unembeddableResourceHtml(rawName, mime, attachments, jiraBaseUrl, mediaOptions) || match
      );
  }

  // Cloud's renderedFields wraps each inline image in a Media Services card:
  // fullscreen button, 156px cropped <img>, blanket, title box, download bar.
  // Swap the whole card for a plain full-size <img>.
  function replaceMediaCardsInHtml(html, adf, attachments, jiraBaseUrl, mediaOptions = {}) {
    let out = String(html || '');
    if (!/data-node-type=["']media["']/i.test(out)) return out;

    const mediaById = new Map(walkAdfMediaNodes(adf).map((media) => [media.id, media]));
    let searchFrom = 0;

    for (;;) {
      MEDIA_CARD_OPEN_RE.lastIndex = searchFrom;
      const open = MEDIA_CARD_OPEN_RE.exec(out);
      if (!open) return out;

      const end = findMediaCardEnd(out, open.index + open[0].length);
      if (end < 0) return out;

      const card = mediaCardDescriptor(open[0]);
      const replacement = card
        ? renderMediaCardHtml(
            card,
            out.slice(open.index, end),
            mediaById,
            attachments,
            jiraBaseUrl,
            mediaOptions
          )
        : '';

      if (!replacement) {
        searchFrom = end;
        continue;
      }
      out = out.slice(0, open.index) + replacement + out.slice(end);
      searchFrom = open.index + replacement.length;
    }
  }

  function stripVideosFromHtml(html) {
    const placeholder = createVideoPlaceholderHtml();
    return String(html || '')
      .replace(/<video\b[^>]*>[\s\S]*?<\/video>/gi, placeholder)
      .replace(/<video\b[^>]*\/>/gi, placeholder)
      .replace(/<video\b[^>]*>/gi, placeholder);
  }

  function resolveMediaInHtml(html, adf, attachments, jiraBaseUrl, mediaOptions = {}) {
    const includeVideo = mediaOptions.includeVideo !== false;
    let out = upgradeThumbnailUrlsInHtml(html, attachments, jiraBaseUrl);
    out = absolutizeAttachmentUrls(out, jiraBaseUrl);
    out = replaceMediaCardsInHtml(out, adf, attachments, jiraBaseUrl, mediaOptions);
    out = replaceUnembeddableResources(out, attachments, jiraBaseUrl, mediaOptions);
    out = tagMediaElementsForHydration(out, mediaOptions);

    const mediaNodes = walkAdfMediaNodes(adf?.type === 'doc' ? adf : adf);
    if (mediaNodes.length) {
      const mediaById = new Map(mediaNodes.map((media) => [media.id, media]));

      out = out.replace(
        /<span\s+class="error">[\s\S]*?\^([a-f0-9-]+)[\s\S]*?<\/span>/gi,
        (match, mediaId) => {
          const media = mediaById.get(mediaId);
          if (!media) return match;
          const attachment = matchMediaToAttachment(media, attachments);
          if (!attachment) {
            const label = escapeHtml(media.alt || mediaId);
            return `<span class="fishhook-media-placeholder">[media: ${label}]</span>`;
          }
          return createMediaElementHtml(attachment, jiraBaseUrl, mediaOptions) || match;
        }
      );
    }

    if (!includeVideo) {
      out = stripVideosFromHtml(out);
    }

    return out;
  }

  return {
    normalizeAdfMediaNode,
    walkAdfMediaNodes,
    normalizeAttachmentName,
    sanitizeAttachmentName,
    findAttachmentByFilename,
    mediaIdHintsFromHtml,
    matchMediaToAttachment,
    createVideoPlaceholderHtml,
    createMediaElementHtml,
    upgradeThumbnailUrlsInHtml,
    replaceMediaCardsInHtml,
    replaceUnembeddableResources,
    stripVideosFromHtml,
    resolveMediaInHtml,
  };
});
