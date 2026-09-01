# fishhook 구조

현재 구현된 동작을 기준으로 한 문서다. 초기 설계 단계의 하네스 계획
(`harness-engineering-plan.md`)은 구현이 끝나 폐기했다 — 필요하면 git 히스토리에 있다.

## 전체 흐름

```text
Fisheye 리뷰 페이지 (/cru/...)
  content/fisheye-content.js
    -> 저장된 Fisheye origin과 현재 origin 비교
    -> Objectives heading 탐색 -> 아이콘 버튼 삽입
    -> 제목/링크/query에서 Jira issue key 추출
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

  content/description-renderer.js  -> 코드블록/인라인 코드/placeholder 보정
  content/media-loader.js          -> <video> hydration (background 경유 blob URL)
  content/image-lightbox.js        -> 클릭 전체화면 오버레이 (이미지/PDF/텍스트)
  content/attachment-list.js       -> 본문 하단 첨부파일 목록 + 타입별 미리보기
  content/issue-meta.js            -> 이슈 타입/상태/Fix·Affects versions/TS 이슈 줄 (배너·패널 공용)
  content/toast-action.js          -> 로그인 안내 토스트의 링크 노출 여부·주소 결정 (DOM 접근 없음)
    -> Objectives 영역 주입 또는 우측 하단 패널 렌더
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
background.js            (전역 없음)                normalizeBaseUrl, getJiraBaseUrl,
                                                  fetchJiraIssue, fetchJiraAttachment,
                                                  isAllowedJiraAttachmentUrl, 메시지 리스너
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
| `FISHHOOK_FETCH_JIRA_CONTENT` | content/popup → background | `issueKey`, `includeVideo`, `includeMarkdown` |
| `FISHHOOK_FETCH_JIRA_ATTACHMENT` | content → background | `url` → `{ ok, base64, contentType }` |
| `FISHHOOK_SHOW_DESCRIPTION_PREVIEW` | popup → content | — |
| `FISHHOOK_GET_ISSUE_KEY` | popup → content | — → `{ ok, issueKey, issueTitle }` |
| `FISHHOOK_SHOW_TOAST` | popup → content | `message`, `kind` |

fetch 실패 코드: `INVALID_ISSUE_KEY`, `JIRA_URL_NOT_CONFIGURED`,
`JIRA_LOGIN_REQUIRED`, `DESCRIPTION_NOT_FOUND`.

`401`/`403` 응답, 또는 JSON이 아닌 로그인 HTML 응답은 모두
`JIRA_LOGIN_REQUIRED`로 취급한다.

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
  -> restoreAdfTableWidths         # 모든 표에 ADF 열 폭을 <colgroup>으로 복원
  -> (본문이 비면) ADF 평문 폴백
```

클립보드 복사는 이 파이프라인을 타지 않는다. `src/adf-markdown.js`가 같은 ADF를
Markdown으로 따로 그린다 — [issue-markdown-copy.md](./issue-markdown-copy.md).

이후 content script의 `description-renderer.js`가 코드 블록을 Fisheye 스타일
code panel로 바꾸고, 인라인 코드(`` ` ``, `{{}}`, `<tt>`)를 통일하고,
남은 `<video>`를 패널에서 `[VIDEO]`로 교체한다.

상세: [adf-table-fallback.md](./adf-table-fallback.md), [jira-media-handling.md](./jira-media-handling.md)

## 권한

```json
"permissions": ["storage", "scripting", "tabs"],
"host_permissions": ["http://*/*", "https://*/*"]
```

Jira REST 호출과 첨부파일 fetch 모두 이 host permission + 브라우저 Jira 세션에
의존한다. 실제 동작은 저장된 Fisheye origin에서만 활성화된다 — 다른 사이트에서는
content script가 아무것도 삽입하지 않는다.

## 이슈 키 추출 규칙

- 리뷰 제목 첫머리의 `KEY-123`
- 제목 링크 href의 `/browse/KEY-123`
- query string의 `?key=KEY-123`
- `RGS-6759` 같은 Fisheye 리뷰 키는 **제외**한다.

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
| `test/issue-key.test.js` | Jira 탭 URL → 이슈 키, origin 비교 |
| `test/issue-meta.test.js` | 이슈 메타 줄 HTML 빌더 (타입·상태 lozenge·버전/TS 태그, 이스케이프) |
| `test/toast-action.test.js` | 로그인 안내 토스트 링크 — 대상 오류, 이슈 URL/기본 경로 우선순위, 스킴 차단 |
| `test/jira-fetch-errors.test.js` | fetch 실패 코드 구분 — 연결 실패, `404` + 세션 확인(로그인 / 이슈 없음), 본문 없음 |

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
- [ ] 툴바 팝업 → Markdown 복사가 본문·표·코드블록을 그대로 담는다.
- [ ] 본문 하단 첨부파일 목록과 이미지 클릭 라이트박스가 동작한다.
