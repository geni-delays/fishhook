# fishhook 구조

현재 구현된 동작을 기준으로 한 문서다. 초기 설계 단계의 하네스 계획
(`harness-engineering-plan.md`)은 구현이 끝나 폐기했다 — 필요하면 git 히스토리에 있다.

## 전체 흐름

```text
Fisheye 리뷰 페이지 (/cru/...)
  content/fisheye-content.js
    -> 저장된 Fisheye origin과 현재 origin 비교
    -> Objectives heading 탐색 -> 아이콘 버튼 삽입
    -> 제목 맨 앞/링크/query에서 Jira issue key 추출 (키는 [A-Z]{2}-\d+)
    -> chrome.runtime.sendMessage(FISHHOOK_FETCH_JIRA_CONTENT)

  background.js (service worker) — storage / fetch / 메시지 계약만
    -> 저장된 Jira origin + 브라우저 Jira 세션
    -> GET /rest/api/{3|2|latest}/issue/{KEY}
         ?fields=summary,description,attachment,project,issuetype,status,fixVersions,versions,
                 customfield_10353
         &expand=renderedFields
    -> renderedFields.description 후처리 (sanitize -> 미디어 해석 -> ADF 폴백)
    -> { ok, html/text, issueTitle, issueType, status, fixVersions, affectsVersions,
         tsIssues, attachments }
    -> includeMarkdown: true 이면 markdown(본문)도 함께 — 툴바 팝업의 복사 기능
    -> metaOnly: true 이면 ?fields=summary,status,assignee 만 (renderedFields 없음)
       -> { ok, issueKey, issueUrl, issueTitle, status, assignee } — 이슈 키 호버카드

  content/description-renderer.js  -> 코드블록/인라인 코드/placeholder 보정
  content/code-copy.js             -> 코드 패널 우상단 복사 버튼
  content/media-loader.js          -> <video> hydration (background 경유 blob URL)
  content/image-lightbox.js        -> 클릭 전체화면 오버레이 (이미지/PDF/텍스트)
  content/attachment-list.js       -> 본문 하단 첨부파일 목록 + 타입별 미리보기
  content/issue-meta.js            -> 이슈 타입/상태/Fix·Affects versions/TS 이슈 줄 (배너·패널 공용)
  content/toast-action.js          -> 로그인 안내 토스트의 링크 노출 여부·주소 결정 (DOM 접근 없음)
  content/issue-link.js            -> Fisheye 화면의 GS-XXXXX 이슈 키에 Jira 링크 (리뷰 페이지 밖에서도 동작)
  content/issue-hovercard.js       -> 그 링크·Jira /browse/ 링크에 hover하면 상태·제목·담당자 카드 (metaOnly fetch)
  src/issue-key.js                 -> 제목에 키가 없을 때 Objectives 본문의 Jira URL에서 키 추출 (팝업과 공용)
  src/font-size.js                 -> 본문 글씨 크기 설정값을 <html>의 CSS 변수로 (옵션 페이지와 공용, 🧪 실험적 기능)
    -> Objectives 영역 주입 또는 우측 하단 패널 렌더

툴바 아이콘 뱃지 (리뷰 알림) — 메시지 없이 background 단독
  background.js
    -> chrome.alarms (3/5/10/30분) · 브라우저 시작 · 설정 변경 · Fisheye 탭 로드
    -> 저장된 Fisheye origin + 브라우저 Fisheye 세션
    -> GET /rest-service/reviews-v1/filter/toReview
    -> chrome.action.setBadgeText (빨강 숫자, 9+ / 회색 !)

툴바 팝업 (popup/popup.js)
  src/popup-menu.js                -> 항목 표시 여부·바로가기 URL 결정 (옵션 페이지와 공용, service worker는 안 씀)
    -> Jira · Fisheye 바로가기     -> chrome.tabs.create (저장된 origin, 메시지 없음)
    -> Description 미리보기        -> FISHHOOK_SHOW_DESCRIPTION_PREVIEW
    -> 이슈 내용 Markdown 복사     -> FISHHOOK_GET_ISSUE_KEY + FISHHOOK_FETCH_JIRA_CONTENT
    -> 환경설정 열기               -> 항상 표시 (숨기면 설정으로 돌아올 길이 없다)
```

API 버전은 `3` → `2` → `latest` 순으로 시도한다. Cloud와 Server/DC를 한 코드로
지원하기 위해서다. 세 번 모두 `fetch`가 예외로 끝나면 서버에 닿지 못한 것이므로
`JIRA_UNREACHABLE`을 돌려주고, `404`를 받았으면 `/rest/api/{version}/myself`로 세션을
확인해 로그인 문제(`JIRA_LOGIN_REQUIRED`)와 이슈 문제(`JIRA_ISSUE_NOT_FOUND`)를 가른다
— Jira Cloud는 미로그인 요청에도 `404`를 주기 때문이다. 셋 모두 응답은 받았지만
본문이 없는 `DESCRIPTION_NOT_FOUND`와 구분된다
([objectives-icon-button-design.md](./objectives-icon-button-design.md) "fetch 실패 코드").

## 서비스 워커 모듈 구성

`background.js`는 storage·network·메시지 계약만 담당하고, Jira 응답을 변환하는
로직은 전부 `src/`에 있다. 번들러가 없으므로 **의존 순서 = `importScripts()` 순서**다.
순서를 틀리면 테스트는 통과하고 Chrome에서만 터진다 — `test/module-wiring.test.js`가
이 순서를 고정한다.

```text
src/adf-html.js          FishHookAdfHtml          ADF -> HTML 렌더러/복구 (의존 없음)
src/adf-markdown.js      FishHookAdfMarkdown      ADF -> Markdown (의존 없음)
src/jira-html.js         FishHookJiraHtml         escape/sanitize/태그 속성/첨부 URL/ADF 평문
src/jira-media.js        FishHookJiraMedia        <- jira-html
                                                  첨부 매칭, 썸네일 승격, media card,
                                                  "Unable to embed resource" 치환
src/jira-adf-restore.js  FishHookJiraAdfRestore   <- jira-media, adf-html, adf-markdown
                                                  ADF 기반 복구 래퍼 + Markdown 본문
src/jira-issue-parse.js  FishHookJiraIssueParse   <- jira-html, jira-media, jira-adf-restore
                                                  parseIssueDescription + 필드 파서들
src/review-inbox.js      FishHookReviewInbox      리뷰 알림 설정 정규화, toReview 응답 개수,
                                                  뱃지 텍스트/색 (의존 없음, 옵션 페이지 공용)
background.js            (전역 없음)                normalizeBaseUrl, getJiraBaseUrl,
                                                  fetchJiraIssue, fetchJiraAttachment,
                                                  isAllowedJiraAttachmentUrl, 메시지 리스너,
                                                  fetchReviewInbox, refreshReviewInbox,
                                                  알람·탭·storage 리스너
```

각 `src/` 모듈은 UMD 헤더로 감싸 두 경로 모두에서 로드된다 — service worker에서는
`importScripts()`가 `root.FishHook*`을 읽고, 테스트에서는 `require()`가 같은 객체를
돌려준다. 그래서 순수 로직 테스트는 서비스 워커 셰임 없이 모듈을 바로 `require`한다.

## 표시 위치 두 가지

| | Objectives 주입 | Description 미리보기 패널 |
|---|---|---|
| 진입 | Objectives 라벨 우측 아이콘 버튼 | 툴바 팝업 / 우측 하단 FAB |
| 요청 옵션 | `includeVideo: true` | `includeVideo: false` |
| 렌더 옵션 | 기본 | `videoMode: 'placeholder'` |
| 동영상 | `<video controls>` 재생 | `[VIDEO]` placeholder |
| 이미지 | `<img src>` + 클릭 확대 | 동일 (최대 높이 420px) |
| 원복 | 원래 Objectives 본문 복원 가능 | 패널 닫기 |

첨부파일 목록은 두 위치 모두 본문 맨 아래에 같은 모양으로 붙는다.

설계 상세: [objectives-icon-button-design.md](./objectives-icon-button-design.md),
미디어 규칙: [jira-media-handling.md](./jira-media-handling.md),
첨부파일 목록: [attachment-list-design.md](./attachment-list-design.md)

## 메시지 계약

| 타입 | 방향 | 필드 |
|------|------|------|
| `FISHHOOK_FETCH_JIRA_CONTENT` | content/popup → background | `issueKey`, `includeVideo`, `includeMarkdown`, `metaOnly` |
| `FISHHOOK_FETCH_JIRA_ATTACHMENT` | content → background | `url` → `{ ok, base64, contentType }` |
| `FISHHOOK_SHOW_DESCRIPTION_PREVIEW` | popup → content | — |
| `FISHHOOK_GET_ISSUE_KEY` | popup → content | — → `{ ok, issueKey, issueTitle }` |
| `FISHHOOK_SHOW_TOAST` | popup → content | `message`, `kind` |

fetch 실패 코드: `INVALID_ISSUE_KEY`, `JIRA_URL_NOT_CONFIGURED`,
`JIRA_LOGIN_REQUIRED`, `DESCRIPTION_NOT_FOUND`.

`401`/`403` 응답, 또는 JSON이 아닌 로그인 HTML 응답은 모두
`JIRA_LOGIN_REQUIRED`로 취급한다.

`metaOnly: true`는 본문을 요청하지 않으므로 `DESCRIPTION_NOT_FOUND`가 나오지 않는다
([issue-hovercard.md](./issue-hovercard.md)).

## Description HTML 파이프라인

`src/jira-issue-parse.js` `parseIssueDescription`:

```text
renderedFields.description
  -> sanitizeHtml                  # script/iframe/이벤트 핸들러 제거
  -> restoreColorMarks             # Jira 색상 마크 -> 인라인 color/background-color
  -> resolveMediaInHtml            # 썸네일→원본, 상대→절대, media card, error span
  -> restoreAdfMacroPlaceholders   # <!-- ADF macro (type='table') --> -> ADF에서 복원
  -> restoreCascadedCodeFences / restoreSplitCodeBlocks
  -> replaceWikiMangledHtml        # 위키 마크업이 새어나오면 문서 전체를 ADF에서 재렌더
  -> foldFlattenedExpands          # 납작해진 expand(<p><b>제목</b></p>)를 <details>로 다시 접음
  -> restoreAdfTableWidths         # 모든 표에 ADF 열 폭을 <colgroup>으로 복원
  -> (본문이 비면) ADF 평문 폴백
```

클립보드 복사는 이 파이프라인을 타지 않는다. `src/adf-markdown.js`가 같은 ADF를
Markdown으로 따로 그린다 — [issue-markdown-copy.md](./issue-markdown-copy.md).

이후 content script의 `description-renderer.js`가 코드 블록을 Fisheye 스타일
code panel로 바꾸고, 인라인 코드(`` ` ``, `{{}}`, `<tt>`)를 통일하고,
남은 `<video>`를 패널에서 `[VIDEO]`로 교체한다.

### 코드 블록 줄 번호

code panel로 바꾼 뒤 `addCodeLineNumbers`가 `pre` 안의 각 줄을
`<span class="fishhook-code-line">`으로 감싼다. 번호 자체는 텍스트가 아니라
`fisheye-content.css`의 CSS 카운터(`::before`)가 그리므로 **코드를 복사해도
번호가 딸려오지 않는다.**

- 나누는 기준은 텍스트가 아니라 `pre`의 HTML이다. `highlightCode`가 만든
  `code-quote` / `code-keyword` / `code-comment` 스팬이 줄바꿈을 걸치면
  줄 끝에서 닫고 다음 줄에서 다시 연다 (`wrapCodeLines`).
- `<br>`도 줄바꿈으로 센다. void 태그는 다시 열지 않는다.
- 코드 블록 끝의 빈 줄 하나는 버린다. 중간의 빈 줄은 번호를 유지한다.
- 패널은 `white-space: pre-wrap`이라 긴 줄이 접히는데, 줄 래퍼가
  `display: block`이므로 번호는 논리적 한 줄에 하나만 붙는다.
- 이미 `.fishhook-code-line`이 있으면 다시 감싸지 않는다 (재렌더 안전).

### 코드 블록 복사 버튼

`content/code-copy.js`(`FishHookCodeCopy.decorate(root, labels)`)가 주입된 본문의
`.code.panel`마다 우상단에 복사 버튼을 붙인다. 호출은 두 곳이다 — Fisheye 인라인
주입(`fisheye-content.js`)과 미리보기 패널(`desc-panel.js`). 둘 다 미디어 hydrate
직전에 부른다. 이미 버튼이 있는 패널은 건너뛰므로 재렌더에 안전하다.

- **복사할 텍스트는 `pre.textContent`가 아니라 줄 래퍼에서 다시 만든다.**
  `wrapCodeLines`가 줄바꿈 문자를 버리기 때문에(`pre-wrap`에서 빈 줄로 렌더되므로)
  `textContent`는 한 줄로 붙어 나온다. `readCodeText`가 `.fishhook-code-line`을
  모아 `\n`으로 잇는다. 줄 번호는 CSS `::before`라 애초에 들어가지 않는다.
- 클립보드는 `navigator.clipboard` → `textarea` + `execCommand` 순으로 시도한다.
  주입 대상 페이지가 http일 수 있어 fallback이 필요하다.
- 버튼에 글자는 없다. 인라인 SVG 아이콘(클립보드 → 체크 / ×)을 쓰고, 결과는
  아이콘 교체 + `title`·`aria-label` 교체로 알린다 (1.2초 뒤 원복). 토스트를
  쓰지 않으므로 `fisheye-content.js`에 의존하지 않는다. 아이콘을 인라인으로 둔
  이유는 호스트 페이지의 폰트를 알 수 없고, 파일로 두면
  `web_accessible_resources`를 같이 관리해야 하기 때문이다. `currentColor`라
  상태 색이 아이콘에 그대로 먹는다.
- 문구는 `fisheye-content.js`의 content script 메시지 테이블에 있다
  (`codeCopyAria`, `codeCopied`, `codeCopyFailed` — 화면에 글자가 없으므로
  전부 `title`/`aria-label`용이다).
  `src/i18n/i18n.js`는 옵션·팝업 전용이라 여기엔 관여하지 않는다.

상세: [adf-table-fallback.md](./adf-table-fallback.md), [jira-media-handling.md](./jira-media-handling.md)

## 렌더된 본문의 글씨 크기

본문 크기는 CSS에 박힌 px이 아니라 `<html>`의 `--fishhook-content-font-size`
변수 하나에서 온다. heading·코드 블록·줄번호 여백은 전부 그 값에 대한 `em` 배수라,
변수 하나를 바꾸면 Objectives 주입부와 미리보기 패널이 같은 비율로 따라간다.

```text
options/options.js  --(fishhook.contentFontSize)-->  chrome.storage.sync
                    --(fishhook.experimentalFeatures)-/  |
                                                         | onChanged (두 키 모두)
src/font-size.js  normalize(12~20px, 기본 13px)           |
                  apply(document, px)   <----------------+  플래그 켜짐
                     -> <html style="--fishhook-content-font-size: 16px">
                  clear(document)       <----------------+  플래그 꺼짐
                     -> 변수 제거, CSS 폴백(13px)으로 복귀
```

변수를 얹는 쪽은 `content/fisheye-content.js`의 `initContentFontSize()` 하나다.
Fisheye 페이지 여부를 가리지 않는다 — 변수는 확장 프로그램 CSS만 읽으므로 다른
사이트에 얹혀도 아무 일도 하지 않고, 대신 패널이 열리기 전에 이미 크기가 잡힌다.

**실험 플래그는 그 함수가 직접 읽는다.** 모듈 전역 `experimentalEnabled`는
`initObjectivesButtonFeature()`가 비동기로 채우므로, 먼저 끝나는 쪽이 정해져 있지
않아 첫 페인트에서 경합이 된다. 값 검증은 `src/font-size.js`에만 있다(`normalize`).
설정 UI와 범위는 [options-page-design.md](./options-page-design.md)의
`글씨 크기` 절 참고.

## 리뷰 알림 뱃지

내가 리뷰해야 할 Fisheye 리뷰 개수를 툴바 아이콘에 뱃지로 띄운다. 별도 서버 없이
service worker가 직접 폴링한다. content script·메시지 계약과는 무관하다.

**조회.** 저장된 Fisheye origin에 `GET /rest-service/reviews-v1/filter/toReview`
(`credentials: 'include'`, `Accept: application/json`). Crucible 기본 필터로, 내가
리뷰어이고 아직 완료하지 않은 리뷰 목록이다. 개수는 `reviewData` 배열 길이다.
브라우저의 Fisheye 로그인 쿠키를 그대로 쓰므로 자격 증명은 저장하지 않는다.

| 응답 | 상태 | 뱃지 |
|------|------|------|
| JSON, `reviewData` 1~9개 | `ok` | 빨강 `#DE350B` + 숫자 |
| JSON, 10개 이상 | `ok` | 빨강 + `9+` |
| JSON, 0개 | `ok` | 없음 |
| `401` / `403` / `200`인데 HTML(로그인 폼으로 리다이렉트) | `login` | 회색 `#6B778C` + `!` |
| 그 밖의 비정상 응답, 연결 실패, `reviewData` 없음 | `error` | 없음 — 지난 숫자를 남기지 않는다 |
| 토글 꺼짐 또는 Fisheye 경로 미설정 | `off` | 없음, 알람도 지운다 |

**언제 확인하나.**

- `chrome.alarms` — 설정한 주기(3/5/10/30분, 기본 5분)마다. service worker는
  주기 사이에도 여러 번 깨어나므로, 알람은 **없거나 주기가 바뀌었을 때만** 다시 만든다.
  매번 만들면 다음 확인이 계속 뒤로 밀린다.
- `runtime.onStartup` / `onInstalled` — 브라우저를 켜면 뱃지가 초기화되므로 바로 채운다.
- `storage.onChanged` — Fisheye 경로·토글·주기가 바뀌면 즉시.
- `tabs.onUpdated` — 저장된 Fisheye origin의 탭 로드가 끝나면. 리뷰를 완료하는 곳이
  Fisheye 페이지라서다. 한 페이지가 `complete`를 여러 번 내므로 **30초에 한 번**으로 제한한다.

**리뷰 상태가 바뀌었을 때 반영 시점.** 리뷰어가 Crucible에서 Complete(승인)하면
그 리뷰는 `toReview` 필터에서 빠진다. 뱃지는 **다음 확인 때** 숫자가 줄고, 0이 되면
사라진다. 상태 변화를 직접 감지하지는 않으므로 반영 시점은 다음 확인이 언제냐에 달렸다.

| 상황 | 반영 시점 |
|------|----------|
| 승인한 뒤 Fisheye 페이지를 새로 열거나 이동함 | 그 페이지 로드가 끝나는 즉시 |
| 위와 같지만 직전 30초 안에 이미 확인했음 | 스로틀에 걸려 건너뜀 → 다음 페이지 로드 또는 다음 주기 |
| 승인만 하고 페이지는 그대로 둠 (Complete가 새로고침 없이 처리될 때) | 다음 주기 — 최대 설정 주기(3~30분)만큼 늦는다 |
| 다른 사람이 리뷰를 닫거나 나를 리뷰어에서 뺌 | 다음 주기 또는 다음 Fisheye 페이지 로드 |
| 새 리뷰에 리뷰어로 지정됨 | 위와 같다 |

리뷰 페이지를 연 순간 이미 한 번 확인하므로, 페이지를 연 뒤 몇 분 안에 승인하는
흔한 흐름에서는 승인 직후 뱃지가 늦게 줄어드는 경우가 많다.

**알려진 한계와 개선안 (미적용).** 승인 직후 즉시 반영하려면 승인 시점을 알아야 한다.
검토한 두 방법은 다음과 같고, 지금은 어느 쪽도 적용하지 않았다.

| 방법 | 방식 | 장단점 |
|------|------|--------|
| A. 요청 감지 (우선 후보) | `chrome.webRequest.onCompleted`로 저장된 Fisheye origin의 POST 완료를 관찰 → 2초 디바운스 후 즉시 확인 (30초 스로틀 무시) | Crucible DOM을 몰라도 되고 버튼·단축키·UI 변경에 강하다. 코멘트 등 다른 POST에도 반응하지만 디바운스로 한 번에 묶는다. 요청 본문은 읽지 않는다. `webRequest` 권한 추가 필요 |
| B. 버튼 클릭 감지 | content script가 Complete/Approve 클릭을 잡아 새 메시지(`FISHHOOK_REFRESH_REVIEW_INBOX`)로 background에 알림 | 권한 추가 없음. 대신 Crucible 버전별 selector에 의존해 깨지기 쉽고, 키보드 단축키 승인은 놓친다 |

뱃지 문구는 숫자와 `!`뿐이라 i18n이 없다. 툴팁(`default_title`)은 바꾸지 않는다.
주기적 요청이 Fisheye 세션 타임아웃을 연장할 수 있다는 점은 알고 쓴다.
설정 UI는 [options-page-design.md](./options-page-design.md) "리뷰 알림" 절 참고.

## 권한

```json
"permissions": ["storage", "scripting", "tabs", "alarms"],
"host_permissions": ["http://*/*", "https://*/*"]
```

Jira REST 호출과 첨부파일 fetch 모두 이 host permission + 브라우저 Jira 세션에
의존한다. 실제 동작은 저장된 Fisheye origin에서만 활성화된다 — 다른 사이트에서는
content script가 아무것도 삽입하지 않는다. `alarms`는 리뷰 알림 폴링용이고,
그 요청도 저장된 Fisheye origin으로만 간다.

## 이슈 키 추출 규칙

- 리뷰 제목 첫머리의 `KEY-123`
- 제목 링크 href의 `/browse/KEY-123`
- query string의 `?key=KEY-123`
- `RGS-6759` 같은 Fisheye 리뷰 키는 **제외**한다.
- 제목에서 키를 찾지 못하면 **Objectives 본문의 Jira 이슈 URL**에서 찾는다
  (`src/issue-key.js`의 `pickJiraIssueKeyFromUrls`).
  - 링크(`<a href>`) 먼저, 그다음 본문 텍스트에 그대로 적힌 URL. 각각 문서 순서대로 첫 번째.
  - **origin이 저장된 Jira(`fishhook.jiraBaseUrl`)와 같은 URL만** 인정한다. TS JIRA 등
    다른 호스트의 링크는 건너뛴다 — fetch는 항상 저장된 Jira로 나가기 때문이다.
  - 키 모양은 Jira 탭 URL 파싱과 같다 (`/browse/KEY`, `?selectedIssue=KEY`, 경로 끝의 KEY).
  - Jira 내용이 이미 주입된 상태면 주입된 화면이 아니라 **저장해 둔 원본 Objectives**를 읽는다.
  - Objectives 버튼, 미리보기 패널, Markdown 복사(`FISHHOOK_GET_ISSUE_KEY`) 모두 같은 규칙을 쓴다.

Objectives heading은 다음 순서로 찾는다.

1. 텍스트가 `Objectives`로 시작하는 `h4.overview-heading`
2. 주변에 `#objectives-markup`이 있는 heading
3. `a.edit-objectives`를 포함한 overview heading

저장된 Fisheye 페이지인데도 못 찾으면 `console.info`로 진단 로그를 남긴다.
다른 사이트에서는 로그를 남기지 않는다.

## 테스트

```bash
node --test
```

| 파일 | 범위 |
|------|------|
| `test/adf-html.test.js` | ADF → HTML 변환기 (병합 셀, 마크, 색상 마크 번역, 이스케이프, 자리표시자 치환) |
| `test/background-integration.test.js` | 실제 `background.js`를 셰임에 올려 `importScripts` 배선까지 포함해 `parseIssueDescription` 검증 |
| `test/module-wiring.test.js` | `importScripts()` 의존 순서와 각 `src/` 모듈의 전역 등록 |
| `test/attachment-matching.test.js` | ADF media ↔ 첨부파일 매칭 6단계 (`src/jira-media.js`) |
| `test/attachment-list-parse.test.js` | `parseAttachmentList` — Cloud/Server content URL, 결측값 (`src/jira-issue-parse.js`) |
| `test/attachment-list.test.js` | 첨부 목록 HTML 빌더, 타입 분류, 크기·날짜 포맷 |
| `test/attachment-transfer.test.js` | 첨부 바이트의 base64 왕복 (메시지 경계 JSON 직렬화) |
| `test/media-images.test.js` | 썸네일 승격, media card 치환, `includeVideo` |
| `test/issue-versions.test.js` | fixVersions / affectsVersions / issueType / status / TS 이슈 파싱 |
| `test/adf-markdown.test.js` | ADF → Markdown (병합 셀 펼침, 코드 펜스, media 자리표시자, 머리말 조립) |
| `test/issue-key.test.js` | Jira 탭 URL → 이슈 키, origin 비교, 본문 URL 목록에서 저장된 Jira의 키 고르기 |
| `test/issue-meta.test.js` | 이슈 메타 줄 HTML 빌더 (타입·상태 lozenge·버전/TS 태그, 이스케이프) |
| `test/toast-action.test.js` | 로그인 안내 토스트 링크 — 대상 오류, 이슈 URL/기본 경로 우선순위, 스킴 차단 |
| `test/code-block.test.js` | 코드 블록 줄 번호(줄 분할, 빈 줄, 하이라이트 스팬 재개, `<br>`)와 복사 텍스트 재구성 |
| `test/jira-fetch-errors.test.js` | fetch 실패 코드 구분 — 연결 실패, `404` + 세션 확인(로그인 / 이슈 없음), 본문 없음 |
| `test/review-inbox.test.js` | 리뷰 알림 — 토글/주기 정규화, `reviewData` 개수, 뱃지(`9+`, 회색 `!`, 오류 시 비움), 실제 `background.js`의 fetch·알람 재생성 조건·Fisheye 탭 로드 스로틀 |
| `test/issue-hovercard.test.js` | 호버카드 HTML(상태/제목/담당자, 이스케이프)·배치 계산·오류 문구 매핑, Jira `/browse/` 링크에서 키 읽기, `metaOnly` 요청 모양 |

UI(Objectives 주입, 패널, 라이트박스)는 자동 테스트가 없다. 각 문서 하단의
수동 검증 체크리스트로 확인한다.

## 수동 검증 체크리스트

`src/` 모듈 분할·`importScripts()` 순서·메시지 계약을 건드렸을 때 확인한다.
`node --test`는 배선 순서를 `test/module-wiring.test.js`로만 잡으므로,
service worker가 실제로 뜨는지는 브라우저에서 봐야 한다.

- [ ] `chrome://extensions`에서 확장을 새로고침한다.
- [ ] **오류 표시가 없다.** service worker가 `ReferenceError`로 죽으면
      `importScripts()` 순서가 틀린 것이다 — "Service Worker (비활성)" 옆
      "오류" 버튼으로 스택을 확인한다.
- [ ] service worker 콘솔에서 `self.FishHookJiraIssueParse`가 객체로 찍힌다.
- [ ] Fisheye 리뷰 페이지에서 Objectives 아이콘 버튼 → 본문·이미지·동영상·표가
      모두 예전과 같이 나온다.
- [ ] 툴바 팝업 → 미리보기 패널에서 동영상이 `[VIDEO]` placeholder로 나온다.
- [ ] 코드 블록 좌측에 줄 번호가 1부터 붙고, 긴 줄이 접혀도 번호가 밀리지 않는다.
- [ ] 코드 블록을 드래그해 복사하면 줄 번호가 섞이지 않는다.
- [ ] 코드 블록에 마우스를 올리면 우상단에 복사 아이콘이 뜨고, 누르면 체크
      아이콘으로 바뀐다. 붙여넣은 내용에 줄바꿈이 살아 있고 줄 번호는 없다.
- [ ] 툴바 팝업 → Markdown 복사가 본문·표·코드블록을 그대로 담는다.
- [ ] 본문 하단 첨부파일 목록과 이미지 클릭 라이트박스가 동작한다.
- [ ] 툴바에 fishhook을 고정하고, Fisheye에 로그인한 상태로 리뷰어로 지정된 미완료
      리뷰가 있으면 아이콘 우하단에 빨간 숫자 뱃지가 뜬다 (10개 이상이면 `9+`)
- [ ] 그 리뷰를 Complete 한 뒤 Fisheye 페이지를 새로 열면 뱃지 숫자가 줄어든다
      (직전 30초 안에 확인했다면 30초 뒤 다음 페이지 로드에서)
- [ ] 리뷰를 Complete 하고 페이지를 그대로 두면, 늦어도 설정 주기 안에 숫자가 줄어든다
- [ ] Fisheye에서 로그아웃하고 다음 확인 때(또는 설정에서 주기를 바꿔 즉시 확인) 회색 `!`
- [ ] 리뷰할 게 없으면 뱃지가 없다
- [ ] service worker 콘솔에서 `await chrome.alarms.get('fishhook.reviewInbox')`의
      `periodInMinutes`가 설정한 주기와 같다
