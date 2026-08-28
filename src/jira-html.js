// HTML and URL primitives shared by the Jira response pipeline.
//
// Nothing here touches chrome APIs or the network - escaping, sanitizing, tag
// attribute editing, attachment URL building and ADF-to-plain-text flattening.
// The media matcher, the ADF repairs and the issue parser all build on these.
//
// Loaded by background.js via importScripts() and by test/ via require().
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishHookJiraHtml = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  function stripHtmlToText(html) {
    return String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function sanitizeHtml(html) {
    return String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
      .replace(/<link\b[^>]*>/gi, '')
      .replace(/<meta\b[^>]*>/gi, '')
      .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, '')
      .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, '')
      .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
      .trim();
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function adfNodeToPlainText(node) {
    if (!node || typeof node !== 'object') return '';
    if (node.type === 'text') return node.text || '';
    if (node.type === 'hardBreak') return '\n';
    if (!Array.isArray(node.content)) return '';
    const inner = node.content.map(adfNodeToPlainText).join('');
    if (node.type === 'paragraph' || node.type === 'heading') return `${inner}\n`;
    return inner;
  }

  function adfToPlainText(adf) {
    if (!adf) return '';
    if (typeof adf === 'string') return adf.trim();
    return adfNodeToPlainText(adf).replace(/\n{3,}/g, '\n\n').trim();
  }

  function absoluteJiraUrl(jiraBaseUrl, path) {
    const value = String(path || '').trim();
    if (!value) return '';
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith('/')) return `${jiraBaseUrl}${value}`;
    return `${jiraBaseUrl}/${value}`;
  }

  function attachmentContentUrl(jiraBaseUrl, attachment) {
    const direct = String(attachment?.content || '').trim();
    if (direct) return absoluteJiraUrl(jiraBaseUrl, direct);
    const id = attachment?.id;
    if (id == null || id === '') return '';
    return `${jiraBaseUrl}/rest/api/3/attachment/content/${encodeURIComponent(String(id))}`;
  }

  function getTagAttr(tag, name) {
    const match = String(tag || '').match(
      new RegExp(`\\s${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i')
    );
    return match ? match[2] : '';
  }

  function setTagAttr(tag, name, value) {
    const existing = new RegExp(`\\s${name}\\s*=\\s*(["'])[\\s\\S]*?\\1`, 'i');
    if (existing.test(tag)) return tag.replace(existing, ` ${name}="${value}"`);
    const selfClosing = /\/>\s*$/.test(tag);
    return `${tag.replace(/\s*\/?>\s*$/, '')} ${name}="${value}"${selfClosing ? ' />' : '>'}`;
  }

  function unescapeHtmlText(text) {
    return String(text || '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&');
  }

  function hasRenderableHtml(html, text) {
    if (text) return true;
    return /<(video|img|table|ul|ol|h[1-6]|p|div)\b/i.test(String(html || ''));
  }

  return {
    stripHtmlToText,
    sanitizeHtml,
    escapeHtml,
    unescapeHtmlText,
    adfToPlainText,
    absoluteJiraUrl,
    attachmentContentUrl,
    getTagAttr,
    setTagAttr,
    hasRenderableHtml,
  };
});
