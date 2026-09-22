'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { matchMediaToAttachment: match } = require('../src/jira-media.js');

const MEDIA_ID = 'f059930b-7143-4a16-9043-2866adb7bb60';

test('matches an attachment whose filename carries the media UUID suffix', () => {
  // Jira Cloud appends " (<media uuid>)" to the stored filename when a name
  // collides, while the ADF media node keeps the clean alt text.
  const attachments = [
    { id: 1, filename: '위협 관리 기본 정보 변경 전.png' },
    { id: 2, filename: `위협 관리 기본 정보 변경 후 (${MEDIA_ID}).png` },
  ];

  const found = match({ id: MEDIA_ID, alt: '위협 관리 기본 정보 변경 후.png' }, attachments);
  assert.strictEqual(found?.id, 2);
});

test('matches when the UUID suffix sits on the alt instead of the filename', () => {
  const attachments = [{ id: 7, filename: '변경 후.png' }];
  const found = match({ id: MEDIA_ID, alt: `변경 후 (${MEDIA_ID}).png` }, attachments);
  assert.strictEqual(found?.id, 7);
});

test('prefers the UUID-tagged attachment over a same-named untagged one', () => {
  const attachments = [
    { id: 10, filename: '변경 후.png' },
    { id: 11, filename: `변경 후 (${MEDIA_ID}).png` },
  ];
  const found = match({ id: MEDIA_ID, alt: '변경 후.png' }, attachments);
  assert.strictEqual(found?.id, 11, 'the media id in the filename is the stronger signal');
});

test('still prefers an exact filename match when no UUID is involved', () => {
  const attachments = [
    { id: 20, filename: 'a.png' },
    { id: 21, filename: 'b.png' },
  ];
  assert.strictEqual(match({ id: 'zzz', alt: 'b.png' }, attachments)?.id, 21);
});

test('refuses to guess when several attachments normalise to the same name', () => {
  const other = '11111111-2222-3333-4444-555555555555';
  const attachments = [
    { id: 30, filename: `변경 후 (${other}).png` },
    { id: 31, filename: '변경 후 (99999999-8888-7777-6666-555555555555).png' },
  ];
  // Neither carries this media's id, and picking either could show the wrong
  // screenshot in a before/after table.
  assert.strictEqual(match({ id: MEDIA_ID, alt: '변경 후.png' }, attachments), null);
});

test('keeps the existing collection/url/id matching order', () => {
  const attachments = [{ id: 309483, filename: 'other.png' }];
  assert.strictEqual(
    match({ id: '309483', collection: 'attachment', alt: 'nope.png' }, attachments)?.id,
    309483
  );
  assert.strictEqual(
    match({ id: 'x', url: '/rest/api/3/attachment/content/309483', alt: 'nope.png' }, attachments)
      ?.id,
    309483
  );
});

test('handles a UUID suffix with no file extension', () => {
  const attachments = [{ id: 40, filename: `dump (${MEDIA_ID})` }];
  assert.strictEqual(match({ id: MEDIA_ID, alt: 'dump' }, attachments)?.id, 40);
});

test('returns null when nothing matches', () => {
  assert.strictEqual(match({ id: 'a', alt: 'x.png' }, [{ id: 1, filename: 'y.png' }]), null);
  assert.strictEqual(match({ id: 'a', alt: 'x.png' }, []), null);
  assert.strictEqual(match(null, [{ id: 1, filename: 'x.png' }]), null);
});

// GS-13251: the ADF media node carries only a Media Services UUID - no alt, no
// `collection: 'attachment'` - so nothing above can name the file. Jira's own
// rendered HTML pairs that UUID with the attachment, and the pipeline harvests it
// before dropping the HTML for an ADF rebuild.
const { mediaIdHintsFromHtml } = require('../src/jira-media.js');

const THUMB_HTML =
  '<p><span class="image-wrap"><a href="/rest/api/3/attachment/content/323761"' +
  ' title="image-20260827-074048.png"><jira-attachment-thumbnail' +
  ' filename="image-20260827-074048.png">' +
  '<img src="https://ims.cloud.genians.com/rest/api/3/attachment/thumbnail/323761"' +
  ' data-attachment-name="image-20260827-074048.png" data-attachment-type="thumbnail"' +
  ' data-media-services-id="0a17e6e2-45a5-4b74-a841-6c7139bba06d"' +
  ' data-media-services-type="file" /></jira-attachment-thumbnail></a></span></p>';

test('harvests the media UUID -> attachment pair out of the rendered HTML', () => {
  const hints = mediaIdHintsFromHtml(THUMB_HTML);
  assert.deepStrictEqual(hints.get('0a17e6e2-45a5-4b74-a841-6c7139bba06d'), {
    attachmentId: '323761',
    filename: 'image-20260827-074048.png',
  });
  assert.strictEqual(mediaIdHintsFromHtml('<p>no media here</p>').size, 0);
});

test('matches a UUID-only media node through the rendered-HTML hint', () => {
  const attachments = [
    { id: '323760', filename: 'image-20260827-074040.png' },
    { id: '323761', filename: 'image-20260827-074048.png' },
  ];
  const media = { id: '0a17e6e2-45a5-4b74-a841-6c7139bba06d', alt: '', collection: '' };

  assert.strictEqual(match(media, attachments), null, 'nothing else can name this node');
  assert.strictEqual(match(media, attachments, mediaIdHintsFromHtml(THUMB_HTML))?.id, '323761');
});

test('falls back to the hint filename when the thumbnail URL carries no id', () => {
  const html =
    '<img src="https://media-cdn.atlassian.com/file/x/image/cdn?width=156"' +
    ' data-attachment-name="shot.png" data-media-services-id="abc-1" />';
  const attachments = [{ id: '5', filename: 'shot.png' }];
  assert.strictEqual(match({ id: 'abc-1' }, attachments, mediaIdHintsFromHtml(html))?.id, '5');
});

test('a hint pointing at a file that is no longer attached falls through', () => {
  const attachments = [{ id: '9', filename: 'other.png' }];
  const hints = mediaIdHintsFromHtml(THUMB_HTML);
  assert.strictEqual(match({ id: '0a17e6e2-45a5-4b74-a841-6c7139bba06d' }, attachments, hints), null);
  assert.strictEqual(match({ id: '9', collection: 'attachment' }, attachments, hints)?.id, '9');
});

test('matches when Jira replaced an unsafe character in the stored filename', () => {
  // Observed on GS-13421: the ADF alt keeps `추가:수정`, the attachment is stored
  // as `추가_수정`, so every name comparison missed and the cell showed
  // `[media: 조직 관리 - 사용자 추가:수정.png]`.
  const attachments = [
    { id: 326255, filename: '조직 관리 - 사용자 추가_수정.png' },
    { id: 326226, filename: '조직관리 - 컬럼 추가.png' },
  ];
  const found = match(
    { id: '26f1e7d7-fc3b-4c60-bee6-0c57a5728460', alt: '조직 관리 - 사용자 추가:수정.png' },
    attachments
  );
  assert.strictEqual(found?.id, 326255);
});

test('refuses to guess when folding unsafe characters leaves several candidates', () => {
  const attachments = [
    { id: 40, filename: 'a_b.png' },
    { id: 41, filename: 'a-b.png' },
    { id: 42, filename: 'a b.png' },
  ];
  // `a:b.png` and `a?b.png` both fold to `a_b.png`; two stored files would too.
  assert.strictEqual(match({ id: 'zzz', alt: 'a:b.png' }, attachments)?.id, 40);
  assert.strictEqual(
    match({ id: 'zzz', alt: 'a:b.png' }, [...attachments, { id: 43, filename: 'a?b.png' }]),
    null
  );
});

test('an exact name still wins over a folded one', () => {
  const attachments = [
    { id: 50, filename: 'a_b.png' },
    { id: 51, filename: 'a:b.png' },
  ];
  assert.strictEqual(match({ id: 'zzz', alt: 'a:b.png' }, attachments)?.id, 51);
});
