// The base font size for rendered Jira content, shared by the options page and
// the content scripts. Gated behind `fishhook.experimentalFeatures` - the caller
// checks that flag and calls `clear` instead of `apply` when it is off.
//
// Nothing here touches chrome APIs: the caller reads storage and hands the raw
// value in. `normalize` is the single place that decides what a stored value
// means, so a value synced from an older or newer build can never put an
// unreadable size on the page.
//
// Loaded by content scripts via the manifest, by options.html via a script tag
// and by test/ via require().
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishHookFontSize = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  const STORAGE_KEY = 'fishhook.contentFontSize';
  // The CSS custom property every content size is expressed against. The
  // headings, the code block and the line-number gutter are all `em` multiples
  // of it, so setting this one value rescales the whole body proportionally.
  const CSS_VARIABLE = '--fishhook-content-font-size';
  // 13px is what the panel body has always used, and the heading ratios below
  // were picked against it - an unset value has to keep rendering unchanged.
  const DEFAULT_PX = 13;
  // Below 12px the code block's line-number gutter stops being readable; above
  // 20px a heading no longer fits the panel's default 480px width on one line.
  const MIN_PX = 12;
  const MAX_PX = 20;

  function normalize(raw) {
    // `Number(null)` and `Number('')` are both 0, which would clamp to MIN_PX
    // and shrink the text for anyone who never set the option.
    if (raw === null || raw === undefined) return DEFAULT_PX;
    if (typeof raw === 'string' && !raw.trim()) return DEFAULT_PX;
    const value = Number(raw);
    if (!Number.isFinite(value)) return DEFAULT_PX;
    const rounded = Math.round(value);
    if (rounded < MIN_PX) return MIN_PX;
    if (rounded > MAX_PX) return MAX_PX;
    return rounded;
  }

  // Set on the document root rather than on each rendered node: the panel lives
  // in a fixed overlay and the Objectives injection lives inside the Fisheye
  // markup, and one property on `<html>` reaches both.
  function apply(doc, raw) {
    const px = normalize(raw);
    const target = doc?.documentElement;
    if (target?.style?.setProperty) target.style.setProperty(CSS_VARIABLE, `${px}px`);
    return px;
  }

  // The experimental flag going off has to undo the variable, not write the
  // default into it: with the property gone the CSS falls back to the size it
  // had before this feature existed, wherever that fallback is declared.
  function clear(doc) {
    const target = doc?.documentElement;
    if (target?.style?.removeProperty) target.style.removeProperty(CSS_VARIABLE);
  }

  return { STORAGE_KEY, CSS_VARIABLE, DEFAULT_PX, MIN_PX, MAX_PX, normalize, apply, clear };
});
