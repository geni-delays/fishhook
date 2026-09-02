'use strict';

// Puts a copy button on every code panel in the injected Jira body.
//
// The text has to be rebuilt from the line wrappers rather than read off
// `pre.textContent`: `description-renderer.js` splits the block into one
// `<span class="fishhook-code-line">` per line and drops the newline characters
// themselves (a newline left inside a `pre-wrap` block would render as an extra
// blank line), so `textContent` would come back as one run-on line.
(function () {
  'use strict';

  if (window.FishHookCodeCopy) return;

  const LOG = '[fishhook][code-copy]';
  const BUTTON_CLASS = 'fishhook-code-copy';
  const LINE_SELECTOR = '.fishhook-code-line';
  const RESET_DELAY_MS = 1200;

  const DEFAULT_LABELS = {
    codeCopyAria: 'Copy code',
    codeCopied: 'Copied',
    codeCopyFailed: 'Copy failed',
  };

  // Inline SVG rather than a glyph or an image: the host page's font is unknown
  // and `web_accessible_resources` would be one more thing to keep in sync.
  // `currentColor` lets the state colors in the stylesheet drive the icon.
  const ICONS = {
    idle:
      '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor"' +
      ' stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<rect x="5.5" y="5.5" width="8" height="9" rx="1.5"></rect>' +
      '<path d="M10.5 3.5v-1a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h1"></path></svg>',
    ok:
      '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor"' +
      ' stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M3 8.5l3.2 3.2L13 5"></path></svg>',
    error:
      '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor"' +
      ' stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false">' +
      '<path d="M4 4l8 8M12 4l-8 8"></path></svg>',
  };

  function escapeAttr(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readCodeText(pre) {
    if (!pre) return '';
    const lines = pre.querySelectorAll ? pre.querySelectorAll(LINE_SELECTOR) : [];
    if (lines.length) return Array.from(lines, (line) => line.textContent || '').join('\n');
    return pre.textContent || '';
  }

  // `navigator.clipboard` is the normal path, but the injected page may be
  // served over plain http (no secure context) or have focus elsewhere, so the
  // textarea fallback stays.
  async function copyText(value) {
    if (!value) return false;
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (_) {
      // Fall through to the textarea path.
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', 'readonly');
      textarea.style.position = 'fixed';
      textarea.style.top = '0';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      return copied;
    } catch (error) {
      console.warn(`${LOG} Could not copy the code block.`, error);
      return false;
    }
  }

  // The button carries no visible text, so the result shows up as an icon swap.
  // `title`/`aria-label` swap with it - that is the only wording a screen reader
  // or a hovering user gets.
  function flash(button, label, state) {
    button.innerHTML = ICONS[state] || ICONS.idle;
    button.dataset.state = state;
    button.title = label;
    button.setAttribute('aria-label', label);
    window.clearTimeout(Number(button.dataset.resetTimer) || 0);
    button.dataset.resetTimer = String(
      window.setTimeout(() => {
        button.innerHTML = ICONS.idle;
        delete button.dataset.state;
        const idle = button.dataset.idleLabel || DEFAULT_LABELS.codeCopyAria;
        button.title = idle;
        button.setAttribute('aria-label', idle);
      }, RESET_DELAY_MS)
    );
  }

  function decorate(root, labels = {}) {
    if (!root || !root.querySelectorAll) return 0;
    const text = { ...DEFAULT_LABELS, ...labels };
    let added = 0;

    root.querySelectorAll('.code.panel').forEach((panel) => {
      if (panel.querySelector(`:scope > .${BUTTON_CLASS}`)) return;
      const pre = panel.querySelector('pre');
      if (!pre) return;

      panel.insertAdjacentHTML(
        'afterbegin',
        `<button type="button" class="${BUTTON_CLASS}" aria-label="${escapeAttr(text.codeCopyAria)}"` +
          ` title="${escapeAttr(text.codeCopyAria)}">${ICONS.idle}</button>`
      );
      const button = panel.querySelector(`:scope > .${BUTTON_CLASS}`);
      button.dataset.idleLabel = text.codeCopyAria;
      button.addEventListener('click', async (event) => {
        // Fisheye binds click handlers on the surrounding review markup.
        event.preventDefault();
        event.stopPropagation();
        const copied = await copyText(readCodeText(pre));
        flash(button, copied ? text.codeCopied : text.codeCopyFailed, copied ? 'ok' : 'error');
      });
      added += 1;
    });

    return added;
  }

  window.FishHookCodeCopy = { decorate, readCodeText };
})();
