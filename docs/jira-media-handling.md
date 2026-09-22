# Jira 미디어(이미지·동영상) 처리

## 목적

Jira Description에 포함된 인라인 첨부파일(이미지, 동영상)을 Fisheye에서 보여줄 때 발생하는 문제를 해결한다.

Jira REST API의 `expand=renderedFields` 응답은 미디어를 제대로 HTML로 변환하지 못하는 경우가 많다.

```html
<!-- 미디어 참조 해석 실패 -->
<span class="error">[^524f6d51-e4fb-475b-9122-24e283d1a95f]</span>

<!-- 매크로·위키 마크업 등 다른 렌더 실패 (미디어 아님) -->
<span class="error">[snmp0-]</span>
```

미디어 오류 span은 본문에 `^`와 UUID(또는 media id)가 포함된다.
`[snmp0-]`처럼 대괄호만 있는 일반 텍스트는 미디어가 아니므로 placeholder로 바꾸지 않고 원문 그대로 표시한다.

또한 첨부파일 URL이 `/rest/api/3/attachment/content/123` 같은 상대 경로이고, Fisheye 페이지에서는 Jira 도메인과 origin이 달라 **동영상**은 content script에서 직접 fetch할 수 없다(CORS). **이미지**는 `<img src>`로 Jira 절대 URL을 바로 넣어 브라우저가 로드한다.

## 표시 위치별 동작

| 표시 위치 | 이미지 | 동영상 |
|-----------|--------|--------|
| Objectives 불러오기 | `<img src>`로 Jira URL 직접 표시 · **클릭 시 전체화면** | background fetch → blob URL 재생 |
| Description 미리보기 패널 | `<img src>`로 Jira URL 직접 표시 · **클릭 시 전체화면** | **`[VIDEO]`** 플레이스홀더만 표시 |
| Jira에서 blob URL 이미지 | `[image: 파일명]` 플레이스홀더 | — |
| 외부 embed (iframe) | 표시하지 않음 | 표시하지 않음 |

미리보기 패널에서는 동영상 스트리밍·레이아웃 이슈를 피하기 위해 재생하지 않는다.
Objectives 영역에서만 동영상을 재생한다.
이미지는 Objectives·미리보기 패널 모두에서 클릭하면 전체화면(라이트박스)으로 확대할 수 있다.

## 처리 흐름

```text
background.js  fetchJiraIssue
  -> Jira REST API (fields=summary,description,attachment, expand=renderedFields)
  -> ADF media 노드 + 첨부파일 목록 매칭
  -> rendered HTML의 error span / 상대 URL 보정
  -> includeVideo 옵션에 따라 동영상 태그 또는 [VIDEO] placeholder 생성
  -> 이미지 <img>에는 src + data-fishhook-media-url 모두 설정

content/description-renderer.js
  -> sanitize, code block 변환, table/inline code 보정
  -> videoMode=placeholder 이면 남은 <video>를 [VIDEO]로 교체
  -> src가 있는 <img>에는 loading shimmer를 붙이지 않음

content/media-loader.js
  -> src가 없는 [data-fishhook-media-url] 요소만 hydration (실질적으로 <video>)
  -> content script → background (FISHHOOK_FETCH_JIRA_ATTACHMENT)
  -> blob URL 생성 후 video.src에 설정

content/image-lightbox.js
  -> Objectives / 미리보기 패널 안의 <img> 클릭 → 전체화면 오버레이
```

## 미디어 해석 (`src/jira-media.js`)

### Jira API 요청

```text
GET {jiraBaseUrl}/rest/api/{3|2|latest}/issue/{KEY}
  ?fields=summary,description,attachment
  &expand=renderedFields
```

### ADF media 노드 매칭

`fields.description`(ADF)에서 `media` 노드를 순회하고, `fields.attachment` 목록과 아래 순서로 매칭한다.

0. **rendered HTML이 알려준 짝** (`mediaIdHints`, 아래 참고)
1. `collection === 'attachment'` 이고 `id`가 첨부파일 ID와 일치
2. `attrs.url`에 포함된 attachment content ID
3. 첨부파일 `filename`에 media UUID가 포함 (아래 참고)
4. `attrs.alt`와 첨부파일 `filename` 일치
5. UUID 접미사를 제거한 이름끼리 일치 — **후보가 정확히 1개일 때만**
6. 파일명에 쓸 수 없는 문자를 `_`로 접은 이름끼리 일치 — **후보가 정확히 1개일 때만**
7. media `id`와 첨부파일 `id` 일치

#### rendered HTML이 알려주는 UUID ↔ 첨부파일 (`mediaIdHintsFromHtml`)

ADF `media` 노드가 UUID만 들고 있으면(`alt` 없음, `collection` 빈 문자열) 아래 규칙 중
어느 것도 걸리지 않는다. 첨부파일에는 UUID가 없고, 노드에는 파일명이 없기 때문이다.

둘을 잇는 정보는 Jira가 렌더한 HTML에만 있다.

```html
<img src=".../rest/api/3/attachment/thumbnail/323761"
     data-attachment-name="image-20260827-074048.png"
     data-media-services-id="0a17e6e2-45a5-4b74-a841-6c7139bba06d">
```

`mediaIdHintsFromHtml(html)`이 `data-media-services-id`가 붙은 `<img>`를 훑어
UUID → `{ attachmentId, filename }` 맵을 만든다. attachment ID는 `src`의
`/attachment/{thumbnail|content}/{id}` · `/secure/thumbnail(s)/{id}` · `/secure/attachment/{id}`
에서 뽑고, 없으면 `data-attachment-name`으로 `findAttachmentByFilename`을 쓴다.

`matchMediaToAttachment(media, attachments, mediaIdHints)`의 **0단계**가 이 맵을 먼저 본다.
Jira 자신이 같은 문서에서 내놓은 짝이므로 이름 비교보다 강한 신호다. 맵이 가리키는
첨부파일이 목록에 없으면 그냥 아래 단계로 흘려보낸다.

이 맵이 결정적인 곳은 **ADF 재렌더 경로**다. 위키 마크업 손상으로
`replaceWikiMangledHtml`이 rendered HTML을 버릴 때, 버리기 **전에** 맵을 뽑아야 한다.
안 그러면 본문 이미지가 전부 `[media: <uuid>]`가 된다 (관측 사례 GS-13251).
Markdown 복사(`buildDescriptionMarkdown`)도 같은 맵을 받는다.

#### 파일명에 쓸 수 없는 문자

Jira는 첨부파일을 저장할 때 파일명에 쓸 수 없는 문자를 `_`로 바꾼다. ADF `alt`에는
원래 이름이 그대로 남는다.

```text
ADF media.attrs.alt : 조직 관리 - 사용자 추가:수정.png
첨부파일 filename   : 조직 관리 - 사용자 추가_수정.png
```

둘 다 틀린 이름이 아니라 같은 파일의 다른 표기다. 이름이 완전히 어긋나므로 3·5단계
어디에도 걸리지 않고 표 셀에 `[media: 조직 관리 - 사용자 추가:수정.png]`만 남는다
(관측 사례 GS-13421).

**6단계**가 양쪽에서 `\ / : * ? " < > |` 를 `_`로 접어 비교한다. 앞선 단계와 같은
이유로 접은 뒤 후보가 2개 이상이면 `null`이다. 정확 일치(`a:b.png` 첨부가 실제로
있는 경우)가 항상 먼저다.

#### 파일명에 붙는 media UUID

같은 이름의 파일이 여러 번 올라가면 Jira Cloud는 첨부파일을 이렇게 저장한다.

```text
ADF media.attrs.alt : 위협 관리 기본 정보 변경 후.png
첨부파일 filename   : 위협 관리 기본 정보 변경 후 (f059930b-7143-4a16-9043-2866adb7bb60).png
```

괄호 안 UUID는 ADF `media.attrs.id`와 같다. 이름 완전 일치로만 비교하면 매칭에 실패해 `[media: …]` placeholder가 뜬다.

- **3단계**가 UUID 포함 여부로 먼저 잡는다. 접미사는 중복을 구분하려고 붙은 것이므로 이름보다 강한 신호다.
- **5단계**는 `\s*\(<uuid>\)\s*`(확장자 앞) 를 양쪽에서 제거하고 비교한다. 정규화 후 후보가 2개 이상이면 `null`을 반환한다 — "변경 전/변경 후" 표에서 엉뚱한 스크린샷을 보여주는 것보다 placeholder가 낫다.

### HTML 후처리

- `<span class="error">[^uuid]</span>` (`^` + media id 패턴) → 매칭된 첨부파일 MIME에 따라 `<video>`, `<img>`, `<a>` 또는 placeholder
- `Unable to embed resource: {파일명} of type {mime}` 평문 → 파일명으로 매칭한 첨부파일의 `<video>`/`<img>`/`<a>` 또는 placeholder (아래 참고)
- `^` 패턴이 없는 `<span class="error">`(예: `[snmp0-]`) → 미디어로 취급하지 않음; background·renderer 모두 원문 텍스트 유지
- `/rest/api/.../attachment/content/...` 상대 URL → `{jiraBaseUrl}` 절대 URL
- 기존 `<video>` / `<img>` src → `data-fishhook-media-url` 속성 추가

### 축소 이미지 → 원본 이미지

Jira는 Description 인라인 이미지를 **두 가지 축소 형태**로 내려준다. 둘 다 원본으로 바꾼다.

#### 1. REST 썸네일 URL (위키 마크업 / 구 첨부)

```html
<img src="https://{jira}/rest/api/3/attachment/thumbnail/307961" alt="image (17).png" width="200" height="150">
```

`upgradeThumbnailUrlsInHtml`이 `<img>`마다 다음 순서로 원본 URL을 찾는다.

1. 썸네일 경로의 ID가 `fields.attachment`에 있으면 그 첨부파일의 content URL
2. 없으면 `data-attachment-name` / `alt` / `title` 파일명으로 `findAttachmentByFilename` 매칭 (UUID 접미사 제거 후 후보가 1개일 때만)
3. `fields.attachment` 자체가 없으면 경로의 ID를 그대로 써서 `thumbnail` → `content` 치환 (같은 첨부파일 ID)
4. 첨부파일 목록은 있는데 매칭 실패 → 그대로 둔다 (엉뚱한 이미지보다 안전)

대상 경로: `/rest/api/{3|2|latest}/attachment/thumbnail/{id}`, `/secure/thumbnail(s)/{id}`

치환된 `<img>`는 `srcset`·`width`/`height` 속성·인라인 `width`/`height`/`max-*` 스타일을 제거하고 `fishhook-jira-media fishhook-jira-image` 클래스와 `data-fishhook-media-url`을 붙인다. **속성을 지우지 않으면 src만 원본으로 바뀌고 화면에는 여전히 썸네일 크기로 보인다.**

#### 2. Media Services 카드 (Cloud 에디터)

`renderedFields`는 이미지를 카드 마크업으로 감싼다. 안쪽 `<img>`는 156×125 crop 썸네일이고, wrapper에 `--media-wrapper-width:156px`가 인라인으로 박혀 있다.

```html
<div class="MediaGroup">
  <div data-type="file" data-node-type="media" data-id="{media uuid}" data-file-name="image (17).png"
       data-file-mime-type="image/png">
    <button>Open image (17).png</button>
    <img src="https://media-cdn.atlassian.com/file/{uuid}/image/cdn?...&width=156&height=125&mode=crop">
    <div id="titleBoxWrapper">image (17).png · 10 Jul 2026, 02:41 PM</div>
    <div id="actionsBarWrapper"><button>Download</button></div>
  </div>
</div>
```

`replaceMediaCardsInHtml`이 `data-node-type="media"` 여는 태그를 찾고 `<div>` 깊이를 세어 **카드 블록 전체**(버튼·타이틀 박스·다운로드 바 포함)를 걷어낸 뒤 다음으로 교체한다. service worker에는 DOMParser가 없어 문자열 스캐너로 처리한다.

| 상황 | 결과 |
|------|------|
| 첨부파일 매칭 성공 | `createMediaElementHtml` → error-span 경로와 동일한 `<img src=".../attachment/content/{id}">` |
| 매칭 실패 (이미지) | 카드의 CDN 토큰을 재사용해 `mode=full-fit&width=1600&height=1600`으로 재작성 |
| 매칭 실패 (동영상) | `includeVideo: false` → `[VIDEO]`, 그 외 `[media: 파일명]` |
| `data-id` 없음 | 카드 유지 |

매칭 키는 ADF `media` 노드(`data-id` = `media.attrs.id`)와 카드 속성(`data-alt` → `data-file-name`, `data-collection`, `data-type`)을 **합쳐서** descriptor를 만들어 `matchMediaToAttachment`에 넘긴다(`mergeCardWithAdfMedia`).

ADF 노드를 통째로 쓰면 안 된다. 동영상의 ADF `media` 노드에는 보통 `alt`가 없고,
파일명은 카드의 `data-file-name`에만 있다. 노드를 그대로 쓰면 그 파일명이 버려져
**매칭 가능한 첨부파일이 있는데도 `[media: …]` placeholder**가 뜬다.
`alt`·`collection`·`mediaType`은 ADF 값이 있으면 그것을, 없으면 카드 값을 쓴다.

카드를 제거하면 본문 텍스트에서 `Open image (17).png`, `10 Jul 2026, 02:41 PM` 같은 카드 UI 문구도 함께 사라진다.

`resolveMediaInHtml` 실행 순서:

```text
upgradeThumbnailUrlsInHtml     # 썸네일 → content URL
absolutizeAttachmentUrls       # 상대 URL → 절대 URL
replaceMediaCardsInHtml        # media card → 원본 <img>
replaceUnembeddableResources   # "Unable to embed resource: …" → 미디어
tagMediaElementsForHydration   # data-fishhook-media-url 부착
error span 치환                # [^uuid] → 미디어
```

### 표 셀 안의 미디어 — "Unable to embed resource"

표 셀처럼 Jira의 HTML 변환기가 포기하는 위치에서는 error span도, media card도,
`<video>`도 나오지 않는다. 실패가 **평문 한 줄**로 온다.

```html
<td class="confluenceTd"><span class="error">Unable to embed resource: A리눅스_파일상세분석요청.mp4 of type video/mp4</span></td>
```

`<span class="error">` 없이 평문만 오는 형태도 있어 두 가지를 모두 처리한다.

`^uuid` 패턴이 없으니 error span 경로에 걸리지 않고, `data-node-type="media"`가
없으니 카드 경로에도 걸리지 않는다. 그대로 두면 첨부파일 목록에는 파일이 보이는데
본문에는 이 문장만 남는다.

`replaceUnembeddableResources`가 이 문구를 잡아 파일명으로 첨부파일을 찾는다.

| 상황 | 결과 |
|------|------|
| 파일명 매칭 성공 | `createMediaElementHtml` → error-span 경로와 동일한 `<video>` / `<img>` / `<a>` |
| 매칭 실패 (동영상) + `includeVideo: false` | `[VIDEO]` |
| 그 외 매칭 실패 | `[media: 파일명]` |

- 파일명은 rendered HTML에서 이스케이프돼 오므로(`a&amp;b.mp4`) 매칭 전에 되돌린다.
- 매칭은 `findAttachmentByFilename`을 쓴다 — UUID 접미사를 제거한 후보가 정확히 1개일 때만
  잡으므로 "변경 전/변경 후" 표에서 엉뚱한 파일을 붙이지 않는다.
- MIME은 문구에 들어 있지만 매칭된 첨부파일의 MIME을 신뢰한다. 문구의 MIME은
  매칭 실패 시 placeholder 종류를 고르는 데만 쓴다.
- `Unable to embed resource in the console log`처럼 `of type {mime}`이 따라오지 않는
  문장은 건드리지 않는다.

#### error span은 통째로 걷어낸다

`<span class="error">`로 감싸 온 경우 **안쪽 텍스트만** 바꾸면 안 된다.

```html
<span class="error"><video ...></video></span>   <!-- 이렇게 남으면 안 된다 -->
```

`description-renderer.js`의 `normalizeMedia`는 `span.error`를 순회하며
`el.textContent`로 라벨을 만드는데, `<video>`는 텍스트가 없어 라벨이 빈 문자열이 되고
`(el.textContent || 'media')` 폴백이 걸린다. 결과는 `^uuid` 패턴이 아니므로
**span 전체가 `media`라는 평문으로 치환되고 플레이어가 사라진다.**

- `src/jira-media.js`: `UNEMBEDDABLE_SPAN_RE`로 감싼 형태를 **먼저** 치환해 span까지 없앤다.
  그 다음 평문 형태를 치환한다.
- `content/description-renderer.js`: `span.error` 안에 이미 해석된 미디어가 있으면
  (`querySelector('[data-fishhook-media-url], .fishhook-media-placeholder, video, img, a')`)
  라벨로 치환하지 않고 자식만 남기고 span을 벗긴다. `el.closest()`는 위로만 올라가므로
  자식에 있는 미디어를 못 잡는다 — 이 가드가 없으면 같은 함정을 다른 경로에서 또 밟는다.

### fetch 옵션: `includeVideo`

content script → background 메시지:

```text
FISHHOOK_FETCH_JIRA_CONTENT
  issueKey: KEY-123
  includeVideo: true | false   // 기본값 true
```

| `includeVideo` | 동영상 MIME 첨부파일 | Jira rendered `<video>` |
|----------------|----------------------|-------------------------|
| `true` (Objectives) | `<video data-fishhook-media-url="...">` | 유지 + hydration |
| `false` (미리보기) | `[VIDEO]` span | strip → `[VIDEO]` |

### 첨부파일 fetch: `FISHHOOK_FETCH_JIRA_ATTACHMENT`

동영상 hydration은 Fisheye content script에서 Jira URL로 직접 `fetch`하면 CORS에 막히므로, background service worker가 대신 fetch한다.

```text
content/media-loader.js
  -> chrome.runtime.sendMessage({ type: 'FISHHOOK_FETCH_JIRA_ATTACHMENT', url })
background.js  fetchJiraAttachment
  -> 설정된 Jira 호스트의 attachment URL만 허용
  -> fetch(url, { credentials: 'include' })
  -> arrayBufferToBase64() -> { ok, base64, contentType }
content/media-loader.js
  -> base64ToBlob() -> URL.createObjectURL -> video.src
```

허용 URL 패턴: `{jiraBaseUrl}`과 동일 호스트의 `/rest/api/.../attachment/content/...` 또는 `/secure/attachment/...`

### 바이트는 반드시 문자열로 건넨다

`chrome.runtime.sendMessage`는 MV3에서 **JSON 직렬화**를 쓴다. 구조화 복제가
아니다. `ArrayBuffer`를 그대로 응답에 담으면 content script 쪽에는 `{}`가
도착하고, `new Blob([{}])`은 조용히 15바이트짜리 `"[object Object]"` 문자열이
된다 — 깨진 이미지, `[object Object]`만 보이는 텍스트 미리보기.

그래서 background가 `arrayBufferToBase64()`로 인코딩하고 content script가
`base64ToBlob()`으로 되돌린다. `String.fromCharCode.apply`는 인자가 약 64k를
넘으면 스택이 터지므로 `0x8000` 단위로 끊어서 인코딩한다.

`test/attachment-transfer.test.js`가 이 왕복을 고정한다. 첫 단언이 "ArrayBuffer는
메시지 경계를 넘지 못한다"는 사실 자체를 검증한다.

## content/media-loader.js

`data-fishhook-media-url`이 있는 요소 중 **src가 비어 있는 것**(주로 `<video>`)만 hydration한다.

```javascript
// content script → background → blob URL
chrome.runtime.sendMessage({ type: 'FISHHOOK_FETCH_JIRA_ATTACHMENT', url })
  -> blob -> URL.createObjectURL(blob) -> element.src
```

- **이미지**: `background.js`가 `<img src="{url}">`를 생성하므로 hydration을 건너뛴다.
- **동영상**: src 없이 `data-fishhook-media-url`만 두고 background fetch 후 blob URL을 연결한다.
- Jira에 로그인된 Chrome 세션이 필요하다.
- `<a>` 첨부파일 링크는 href만 절대 URL로 두고 fetch하지 않는다.
- fetch 실패 시 `fishhook-jira-media--failed` 클래스 적용.

## content/image-lightbox.js

Objectives(`.fishhook-objectives-inject`)와 Description 미리보기 패널(`.fishhook-desc-panel__body`) 안의 이미지에 전체화면 확대를 제공한다.

| 동작 | 설명 |
|------|------|
| 클릭 | capture 단계 이벤트로 `<img>` 클릭 → 전체화면 오버레이에 같은 URL 표시 |
| 커서 | 로드된 이미지에 `cursor: zoom-in` |
| 닫기 | `Esc`, 배경 클릭, 우상단 `×` |
| 제외 | `fishhook-jira-media--loading`, `fishhook-jira-media--failed`, src 없는 이미지 |

`FishHookImageLightbox.attach(root, { closeAria })`는 미리보기 본문이 채워질 때 `desc-panel.js` / `fisheye-content.js`에서 호출한다. 리스너는 문서에 한 번만 등록된다.

## description-renderer.js

`render(html, options)` 옵션:

| 옵션 | 값 | 동작 |
|------|-----|------|
| `videoMode` | `'placeholder'` | 모든 `<video>` → `[VIDEO]` span |

미리보기 패널(`desc-panel.js`)에서만 `{ videoMode: 'placeholder' }`를 전달한다.

기타 후처리:

- Jira `span.error` 중 `^` + media id 패턴만 → `[media: ...]` placeholder (background에서 해석되지 않은 경우)
- `^` 패턴이 없는 `span.error`(예: `[snmp0-]`) → placeholder 변환 없이 원문 텍스트로 치환
- `blob:` 이미지 → `[image: 파일명]` placeholder
- `<iframe>` 제거 (외부 embed)

### 인라인 코드

Jira rendered HTML과 plain text 양쪽을 맞춘다.

| 입력 | HTML 출력 |
|------|-----------|
| 본문 텍스트의 `` `text` `` | `<code class="wiki-inline-code">text</code>` |
| 본문 텍스트의 `{{text}}` | `<code class="wiki-inline-code">text</code>` |
| Jira rendered `<tt>` | `wiki-inline-code` 클래스 추가 |
| Jira rendered `<code>`, `<kbd>` (블록 코드 제외) | `wiki-inline-code` 클래스로 통일 |

표 셀 안의 `` `...` `` / `{{...}}`도 동일 규칙으로 변환한다. `pre`·`.code.panel` 안의 코드는 블록 코드로 취급해 인라인 스타일을 적용하지 않는다.

`fisheye-content.css`에서 Cloud Jira 인라인 코드와 비슷하게 스타일한다.

```css
line-height: inherit;
padding-top: 2px;
padding-right: 0.5ch;
padding-bottom: 2px;
color: #292a2e;
white-space: pre-wrap;
background-color: #0515240f;
```

monospace `font-family`·border·border-radius는 사용하지 않고 본문 기본 폰트를 따른다.

## CSS 클래스

| 클래스 | 용도 |
|--------|------|
| `fishhook-media-placeholder` | 이미지/미디어/동영상 placeholder 공통 |
| `fishhook-video-placeholder` | `[VIDEO]` 전용 |
| `fishhook-jira-video` | Objectives 동영상 플레이어 (background fetch 후 blob URL) |
| `fishhook-jira-image` | Jira attachment URL을 src로 직접 표시하는 이미지 |
| `fishhook-jira-media--loading` | src 없는 미디어 fetch 전 shimmer (동영상) |
| `fishhook-jira-media--failed` | fetch 실패 |
| `fishhook-image-lightbox` | 이미지 전체화면 오버레이 |
| `wiki-inline-code` | 인라인 코드 (`code` / `tt` / 백틱·`{{}}` 변환 결과) |

## 제한 사항

- **Jira 로그인 필수**: 이미지 `<img src>`와 동영상 background fetch 모두 Chrome Jira 세션에 의존한다.
- **이미지 vs 동영상 fetch 경로**: 이미지는 `<img src>` 직접 로드, 동영상만 background `FISHHOOK_FETCH_JIRA_ATTACHMENT`를 사용한다. Fisheye origin에서 Jira로 content script fetch는 CORS로 실패한다.
- **대용량 동영상**: 전체 파일을 fetch한 뒤 blob URL로 재생하므로 로딩 시간이 길 수 있다. Range 스트리밍은 지원하지 않는다.
- **Jira Cloud Media Services UUID**: 공개 Media API가 없어 ADF `media.id`(UUID)와 첨부파일 ID가 직접 매칭되지 않을 수 있다. 이 경우 `alt`(파일명) 또는 rendered error span UUID로 매칭을 시도한다.
- **YouTube 등 외부 embed**: `<iframe>`은 보안상 제거한다.

## 미디어 폭

Cloud는 ADF `mediaSingle`의 `attrs.width`(+`widthType`)를 wrapper의
`--media-wrapper-width: 475px`로 그린다. 이 값을 버리면 `<img>`가 원본 픽셀 크기로
렌더되고, 원본이 컨테이너보다 크면 `max-width: 100%`에 걸려 **항상 full width**가 된다.
(rendered HTML 경로의 `markAsFishhookImage()`는 썸네일 크기를 일부러 지우므로 크기 정보가
아예 없다.)

- `src/adf-html.js`: `mediaWidthDecl()`이 `data-fishhook-mediawidth="true"`와
  `--fishhook-media-width`를 붙인다. `widthType=percentage`는 `%`, 그 외는 `px`.
- CSS: `width: min(var(--fishhook-media-width), 100%)`로 클램프한다. 표 폭(`--fishhook-table-width`)과
  같은 방식이다.
- `content/description-renderer.js`: 이 요소에는 `width: 100%`를 강제하지 않는다.

폭 정보가 없는 미디어(`attrs.width` 없음)는 기존처럼 컨테이너를 채운다.

## 미디어 wrap 레이아웃

ADF `mediaSingle`의 `layout` 속성이 `wrap-left`/`wrap-right`이면 Jira는 뒤따르는 본문을
이미지 옆으로 흘려보낸다. 이 정보를 버리면 이미지가 다음 문단·heading **위**에 통째로
쌓여 Cloud와 위치가 달라진다.

- `src/adf-html.js`: wrap 레이아웃만 `data-fishhook-media-layout="wrap-left|wrap-right"`로
  남긴다. `align-start`, `center` 등 본문을 흘리지 않는 레이아웃은 붙이지 않는다.
- `content/fisheye-content.css`, `content/desc-panel.css`: 해당 요소를 `float`시키고
  `max-width: 45%`로 제한한다. 본문 블록에는 `::after { clear: both }`로 float를 닫는다.
- `content/description-renderer.js`: `mediaSingle`에 강제하던 `width: 100%`는 wrap
  레이아웃일 때 건너뛴다. 폭을 꽉 채우면 float해도 본문이 아래로 밀린다.

## 관련 파일

```text
background.js                  # Jira REST 호출, attachment fetch 프록시
src/jira-media.js              # 첨부파일 매칭, 썸네일 승격, media card, includeVideo
src/jira-html.js               # escape/sanitize/태그 속성/첨부 URL
src/jira-adf-restore.js        # ADF 기반 복구 래퍼 (renderMedia + mediaIdHints 주입)
src/jira-issue-parse.js        # parseIssueDescription — 위 단계를 순서대로 실행
src/adf-html.js                # ADF -> HTML 폴백 (병합 셀 표 복원, docs/adf-table-fallback.md)
content/description-renderer.js
content/media-loader.js        # 동영상 hydration (background 경유)
content/image-lightbox.js      # 이미지 클릭 전체화면
content/desc-panel.js          # includeVideo: false, videoMode: placeholder
content/fisheye-content.js     # Objectives: includeVideo 기본 true, hydration + lightbox
content/fisheye-content.css    # 미디어/placeholder/라이트박스/인라인 코드/wrap 레이아웃 스타일
content/desc-panel.css         # 미리보기 패널 이미지 max-width / max-height 420px, wrap 레이아웃
```

## 수동 검증 체크리스트

- [ ] Objectives: 동영상 첨부 이슈 → `<video controls>` 재생
- [ ] Objectives: 이미지 첨부 이슈 → 이미지 표시
- [ ] Objectives / 미리보기 패널: 이미지 클릭 → 전체화면 확대, Esc/배경/×로 닫기
- [ ] 미리보기 패널: 동영상 첨부 이슈 → `[VIDEO]`만 표시, 재생 없음
- [ ] 표 셀 안에 동영상이 들어간 이슈 → Objectives에서 `Unable to embed resource: …` 문장이
      아니라 `<video controls>` 재생, 미리보기 패널에서는 `[VIDEO]`
- [ ] 같은 이슈에서 셀에 `media`라는 평문만 남지 않는지 (error span 통째 치환 회귀)
- [ ] Cloud 에디터로 올린 동영상(media card, ADF에 `alt` 없음) → `[media: 파일명]`이 아니라
      `<video controls>` 재생
- [ ] 미리보기 패널: 이미지 첨부 이슈 → 이미지 표시 (썸네일 크기가 아닌 원본, 최대 높이 420px)
- [ ] Cloud 에디터 이미지(media card) 이슈 → 카드 UI 문구·다운로드 버튼 없이 이미지만 크게 표시
- [ ] Jira 미로그인 → 동영상 fetch 실패, 이미지 깨짐 가능, 본문 텍스트는 표시
- [ ] Description 본문만 동영상인 이슈 → Objectives/미리보기 모두 빈 화면이 아님
- [ ] Objectives / 미리보기 패널: `` `inline` ``, `{{inline}}`, `<tt>` → Cloud Jira 스타일 인라인 코드 표시
- [ ] `[snmp0-]` 등 대괄호 일반 텍스트 → `[media: ...]` placeholder 없이 원문 표시
- [ ] Cloud에서 폭이 지정된 이미지(예: 475px) → Objectives / 미리보기 패널에서도 컨테이너를
      꽉 채우지 않고 지정 폭으로 표시 (패널이 더 좁으면 패널 폭까지 축소)
- [ ] 파일명에 `:` 같은 문자가 들어간 이미지(GS-13421) → `[media: …:… .png]`가 아니라 실제 이미지로 표시
- [ ] 위키 마크업 손상으로 ADF 재렌더가 걸리는 이슈(GS-13251) → 본문 이미지가 `[media: <uuid>]`가
      아니라 실제 이미지로 표시, 프롬프트 복사에도 `![파일명](파일명)`
- [ ] Cloud에서 본문 오른쪽에 붙어 있는 이미지(`wrap-right`) → Objectives / 미리보기 패널에서도
      heading 위가 아니라 본문 오른쪽에 표시, 본문이 이미지 옆으로 흐름
