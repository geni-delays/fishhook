# AGENTS.md

fishhook 저장소에서 작업할 때 알아야 할 규칙.

## 필수: 코드를 고쳤으면 반드시 함께 한다

동작을 바꾸는 작업(기능 추가, 버그 수정, 리팩터링으로 인한 동작 변화)은
**아래 셋을 모두 끝내야 완료**다. 하나라도 빠지면 작업이 끝난 게 아니다.
사용자가 따로 요청하지 않아도 기본으로 수행한다.

### 1. 문서 업데이트

- 바꾼 동작이 적힌 `docs/` 문서를 같이 고친다. 목록은 [docs/README.md](docs/README.md).
- 새 동작이 어느 문서에도 없으면 가장 가까운 문서에 절을 추가한다.
- 해당 문서 하단의 **수동 검증 체크리스트**에도 항목을 추가한다.
- 메시지 타입·storage 키·설정 항목·파일 구조가 바뀌면
  [docs/architecture.md](docs/architecture.md)와 이 문서(AGENTS.md), `README.md`도 확인한다.

특히 [jira-media-handling.md](docs/jira-media-handling.md)와
[adf-table-fallback.md](docs/adf-table-fallback.md)는 매칭 순서·치환 규칙이
단계별로 적혀 있어서, 코드만 고치면 바로 어긋난다.

### 2. 버전 업그레이드

`manifest.json`의 `version`을 올린다. **`package.json`이 없으므로 이게 유일한 패키지 버전이다.**

| 변경 | 올리는 자리 |
|------|------------|
| 버그 수정, 문구 수정, 스타일 보정 | patch (`0.2.6` → `0.2.7`) |
| 기능 추가, 설정 항목 추가, 동작 방식 변경 | minor (`0.2.6` → `0.3.0`) |
| 기존 설정·저장값과 호환되지 않는 변경 | major |

문서만 고친 커밋은 올리지 않는다.

**한 커밋에 한 번만 올린다.** 기준은 커밋(= 대화 한 세션에서 이어 만드는 하나의
작업)이지 사용자 요청 횟수가 아니다. 같은 작업을 여러 차례 주고받으며 다듬는 동안
매 턴 버전을 올리면 커밋 하나에 `0.13.0` → `0.17.1` 같은 도약이 생긴다.

- 세션에서 처음 동작을 바꿀 때 한 번 올리고, 이후 턴에서는 **그 값을 그대로 둔다**
- 뒤 턴에서 변경 성격이 커졌으면(patch로 올렸는데 기능 추가가 됐으면) 자리를
  올려 잡되, 여전히 시작 버전 기준으로 **한 칸만** 간다 (`0.13.0` → `0.14.0`)
- 이미 커밋한 작업에 이어 새 작업을 시작하면 그때 다시 한 번 올린다

### 3. 테스트

```bash
node --test
```

디렉터리 인자(`node --test test/`)는 Windows에서 모듈 해석 오류가 나므로
인자 없이 자동 탐색을 쓴다. 특정 파일만 돌릴 때는 경로를 직접 나열한다.

로직을 바꿨으면 `test/`에 케이스를 추가한다. UI는 자동 테스트가 없으므로
`chrome://extensions`에서 확장을 새로고침하고 문서의 수동 검증 체크리스트로 확인한다.

## 프로젝트 성격

- Chrome Extension Manifest V3. **빌드 도구·번들러·의존성 없음.**
- `package.json`이 없다. 패키지 버전은 `manifest.json`의 `version`이 유일한 소스다.
- 모든 스크립트는 클래식(non-module) 스크립트다. `import`/`export`를 쓰지 않는다.
  - content script는 IIFE로 감싸고 필요한 것만 `window`에 노출한다.
  - `src/adf-html.js`처럼 background와 test가 함께 쓰는 파일은
    service worker에서는 `importScripts()`, test에서는 `require()`로 로드된다.
    두 경로 모두에서 동작하도록 `globalThis` / `module.exports`를 함께 다룬다.

## src/ 와 background.js 의 경계

`background.js`에는 **storage·network·메시지 계약만** 둔다. Jira 응답을 변환하는
로직은 `src/`에 있고 chrome API를 쓰지 않는다. 그래서 테스트가 service worker 셰임
없이 모듈을 바로 `require`할 수 있다 — 새 로직은 이 경계를 따라 넣는다.

| 파일 | 전역 | 의존 |
|------|------|------|
| `src/font-size.js` | `FishHookFontSize` | 없음 (background 아닌 content script·옵션 페이지가 쓴다) |
| `src/jira-html.js` | `FishHookJiraHtml` | 없음 |
| `src/jira-media.js` | `FishHookJiraMedia` | jira-html |
| `src/jira-adf-restore.js` | `FishHookJiraAdfRestore` | jira-media, adf-html, adf-markdown |
| `src/jira-issue-parse.js` | `FishHookJiraIssueParse` | jira-html, jira-media, jira-adf-restore |
| `src/review-inbox.js` | `FishHookReviewInbox` | 없음 (background와 옵션 페이지가 함께 쓴다) |
| `src/popup-menu.js` | `FishHookPopupMenu` | 없음 (background 아닌 툴바 팝업·옵션 페이지가 쓴다) |

**번들러가 없으므로 의존 순서 = `background.js`의 `importScripts()` 순서다.**
순서를 틀리면 `node --test`는 통과하고 Chrome에서만 `ReferenceError`가 난다.
`test/module-wiring.test.js`가 이 순서를 고정하니, 모듈을 추가하면 그 테이블에도
같이 넣는다. 구조 상세는 [docs/architecture.md](docs/architecture.md)
"서비스 워커 모듈 구성" 절.

## 코드 규칙

- 파일 상단에 `'use strict';`.
- 로그 접두사: `[fishhook][background]`, `[fishhook][fisheye]` 등 `LOG` 상수로 통일.
- 메시지 타입은 `FISHHOOK_` 접두사. 현재 존재하는 것은 다섯뿐이다.
  | 타입 | 방향 | 용도 |
  |------|------|------|
  | `FISHHOOK_FETCH_JIRA_CONTENT` | content/popup → background | 이슈 본문/메타 fetch (`includeVideo`, `includeMarkdown`, `metaOnly` 옵션) |
  | `FISHHOOK_FETCH_JIRA_ATTACHMENT` | content → background | 첨부파일 바이트 fetch (CORS 우회) |
- **메시지 응답에 `ArrayBuffer`/`Blob`을 담지 않는다.** `chrome.runtime.sendMessage`는
  JSON 직렬화라서 `{}`로 뭉개진다. 바이너리는 base64 문자열로 건넨다
  ([jira-media-handling.md](docs/jira-media-handling.md) 참고).
  | `FISHHOOK_SHOW_DESCRIPTION_PREVIEW` | popup → content | 미리보기 패널 열기 |
  | `FISHHOOK_GET_ISSUE_KEY` | popup → content | 현재 화면의 이슈 키/제목 조회 (복사 기능) |
  | `FISHHOOK_SHOW_TOAST` | popup → content | 페이지 위에 토스트 표시 (복사 완료 알림) |
- storage 키는 `fishhook.` 접두사 (`chrome.storage.local`).
- 사용자 노출 문구를 코드에 하드코딩하지 않는다. i18n 키를 쓴다.

## i18n 주의

**런타임이 실제로 읽는 것은 `src/i18n/i18n.js` 안의 인라인 메시지 객체다.**
`src/i18n/ko.yml` / `en.yml`은 원래 빌드 원본으로 설계됐지만
빌드 스크립트가 없어서 지금은 참조용 사본이다. `_locales/`도 없다.

문구를 고칠 때는 **`i18n.js`를 반드시 고치고**, yml도 같이 맞춰 두면 좋다.
yml만 고치면 화면에 아무 변화가 없다.

## 보안 기본값

- Jira에서 받은 HTML은 `sanitizeHtml`을 거친다. `<script>`, `<iframe>`, 이벤트 핸들러 속성 제거.
- ADF → HTML 변환(`src/adf-html.js`)에서 텍스트·속성은 전부 이스케이프하고,
  `href`는 `http(s):` / `mailto:` / `tel:` / `/`만 허용한다.
- background의 attachment fetch는 **설정된 Jira 호스트의 attachment 경로만** 허용한다.
- 매칭이 애매하면 엉뚱한 이미지를 보여주는 대신 placeholder로 떨어뜨린다.

## 저장소에 남기는 값은 익명이다

**테스트 픽스처·주석·문서에 실제 사내 값을 쓰지 않는다.** 실제 이슈를 보고 고친
버그라도, 저장소에 남기는 것은 중립 예시다. 한 번 커밋되면 git 히스토리에서 지우기
어렵고, 저장소를 공개로 돌릴 가능성이 있기 때문이다.

| 쓰지 않는 것 | 대신 쓰는 것 |
|--------------|-------------|
| 실제 Jira/Fisheye 호스트명 | `jira.example.com`, `fisheye.example.com`, `tech.example.com/jira` |
| 실재하는 이슈 번호 (`GS-13421` 등) | 번호를 빼고 증상만 서술. 주석은 `Observed case:` |
| 실제 첨부 파일명·화면 이름 | `변경 전.png`, `자료 A:B.png`, `분석 자료.mp4` |
| 제품 용어가 드러나는 본문/표 픽스처 | `항목 A`, `{{MACRO}}`, `[abc0-]` |

`GS-12345` / `TS-1234` 같은 **형식 자리표시자는 그대로 쓴다** — 실재 이슈가 아니라
"두 글자 프로젝트 키" 규칙을 설명하는 자리다.

재현에 쓴 실제 이슈 번호는 커밋 메시지나 리뷰 코멘트에 남기고 코드에는 넣지 않는다.
다 고친 뒤 이 한 줄로 확인한다 — 정규식 안의 `jira\.example\.com`처럼 이스케이프된
형태는 평문 검색에 안 걸리니 **치환 후 `node --test`까지 돌려야 한다.**

```bash
grep -rniE "<사내 도메인>|GS-1[0-9]{4}" --exclude-dir=.git .
```

(도메인은 직접 넣는다. 이 문서에 적어 두면 그 자체가 남는다.)

## 작업 완료 체크리스트

작업을 마쳤다고 보고하기 전에 확인한다.

- [ ] `node --test` 통과
- [ ] 로직 변경분에 대한 테스트 추가
- [ ] 바뀐 동작이 `docs/`의 해당 문서에 반영됨
- [ ] 문서의 수동 검증 체크리스트에 항목 추가
- [ ] `manifest.json` `version` 상향 — **이번 커밋에서 아직 안 올렸을 때만**
- [ ] `chrome://extensions` 새로고침 후 실제 동작 확인
- [ ] 테스트·문서에 실제 호스트명·이슈 번호·첨부 파일명이 들어가지 않았다 (위 `grep` 0건)
