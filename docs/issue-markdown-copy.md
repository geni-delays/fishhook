# 이슈 내용 Markdown 복사

## 목적

AI에게 코드 리뷰를 시킬 때 diff만 주면 배경이 빠진다. Jira 이슈 본문을 프롬프트에
같이 붙이면 리뷰가 정확해진다. 툴바 팝업의 **이슈 내용 Markdown 복사**는 지금 보고
있는 화면의 Jira 이슈를 프롬프트에 바로 붙일 수 있는 Markdown으로 클립보드에 넣는다.

화면 표시용 HTML도, `adfToPlainText`의 평문도 쓰지 않는다. 둘 다 표·코드블록·리스트
구조가 사라져서 AI가 읽을 때 손해다. **ADF를 Markdown으로 다시 그린다.**

## 진입점

툴바 팝업 버튼 하나로 두 화면을 처리한다. 이 버튼은 **기본으로 꺼져 있어서**, 환경설정
"툴바 팝업 메뉴" 카드의 `이슈 내용 Markdown 복사 버튼`을 켜야 팝업에 나타난다.

| 현재 탭 | 이슈 키를 얻는 방법 |
|---------|--------------------|
| 저장된 Jira origin (`fishhook.jiraBaseUrl`)과 같은 페이지 | **URL에서 직접 파싱** (`src/issue-key.js`) |
| 그 외 (Fisheye 리뷰 페이지) | content script에 `FISHHOOK_GET_ISSUE_KEY` 요청 |

- Jira Cloud는 React로 그려서 DOM 구조가 자주 바뀐다. 그래서 Jira 쪽은 DOM을 보지 않고
  URL만 읽는다. 지원하는 형태:
  `/browse/KEY`, `?selectedIssue=KEY`, `?issueKey=KEY`,
  `/jira/software/c/projects/X/issues/KEY`, `/jira/servicedesk/.../KEY`,
  `/secure/RapidBoard.jspa?...&selectedIssue=KEY`.
- **origin이 저장된 Jira와 일치할 때만** URL의 키를 인정한다. background fetch는 항상
  저장된 Jira 호스트로 나가므로, 다른 인스턴스의 키를 그대로 쓰면 엉뚱한 서버를 때린다.
- 클립보드 쓰기는 **팝업 문서**에서 한다. content script에서 쓰면 페이지가 포커스를
  잃은 상태라 `Document is not focused`로 실패한다.
  `navigator.clipboard.writeText` → 실패 시 textarea + `execCommand('copy')` 폴백.

## 출력 형태

```markdown
# [PROJ-123] 로그인 실패 시 재시도 누락
https://jira.example.com/browse/PROJ-123
타입: Bug · 상태: In Progress · Fix versions: 3.2.0 · Affects versions: 3.1.0 · TS issue: TS-49787

---

## 재현 절차

1. 로그인 시도
   - 세션 만료 상태

| 케이스 | 기대 | 실제 |
| --- | --- | --- |
| 401 | 재시도 | 종료 |

```java
retry(3);
```

![capture.png](capture.png)
```

- 머리말은 **팝업**이 `buildIssueMarkdown`으로 조립한다. 라벨이 i18n이기 때문이다
  (`src/i18n/i18n.js`는 `window` IIFE라 service worker에서 못 읽는다).
  background는 **본문 Markdown만** 만들어 `markdown` 필드로 넘긴다.
- 값이 없는 메타 항목은 줄에서 뺀다. 본문이 비면 `copy.noDescription`.
- **첨부파일 목록은 넣지 않는다.** 본문 안의 이미지·동영상은 자리표시자로 남는다.

## ADF → Markdown 매핑

`src/adf-markdown.js` `renderAdfToMarkdown`.

| ADF | Markdown |
|-----|----------|
| `heading` | `#`~`######` (level은 1~6으로 클램프) |
| `paragraph` | 문단, 블록 사이 빈 줄 |
| `strong` / `em` / `code` / `strike` | `**`, `*`, `` ` ``, `~~` |
| `link` | `[텍스트](url)` — `http(s):`/`mailto:`/`tel:`/`/`만 허용, 나머지는 텍스트만 |
| `underline`, `textColor`, `backgroundColor`, `subsup` | 마크를 버리고 텍스트만 |
| `bulletList` / `orderedList` | `- ` / `1. `, 중첩은 마커 폭만큼 들여쓰기. `order` 속성이 있으면 그 번호부터 |
| `taskList` / `taskItem` | `- [x]` (`state === 'DONE'`) / `- [ ]` |
| `blockquote` | `> ` 접두 |
| `panel` | `> **INFO**` 등 패널 종류를 대문자로 + 인용 본문 |
| `codeBlock` | ``` 펜스 + 언어. 본문에 ```가 있으면 ````로 넓힌다 |
| `rule` | `---` |
| `table` | GFM 표. 첫 행이 헤더 |
| `media`, `mediaSingle`, `mediaGroup`, `mediaInline` | 이미지 `![파일명](파일명)`, 동영상 `[video: 파일명]`, 그 외 `[media: 파일명]`, 이름을 못 찾으면 `[media]` |
| `expand` / `nestedExpand` | `**제목**` + 본문 |
| `inlineCard` / `blockCard` / `embedCard` | `<url>` |
| `mention` / `emoji` / `status` / `date` | `@이름` / 이모지 텍스트 / `[상태]` / 날짜 텍스트 |
| `layoutSection` / `layoutColumn` | 컬럼을 풀어서 본문만 |
| 그 외 | children을 유지한다 (모르는 노드라고 내용을 버리지 않는다) |

규칙:

- **병합 셀은 펼친다.** Markdown에 rowspan/colspan이 없다. 점유 그리드를 만들어
  병합 셀이 덮는 모든 칸에 같은 내용을 반복해 넣는다. 빈 칸으로 두면 라벨이 조용히
  사라져서 표를 잘못 읽게 된다.
- 표 셀은 한 줄이어야 하므로 줄바꿈을 `<br>`로 바꾸고 `|`는 `\|`로 이스케이프한다.
- **그 외 Markdown 이스케이프는 하지 않는다.** `_`나 `*`까지 전면 이스케이프하면
  식별자(`my_var_name`)가 지저분해지고, 정작 읽는 쪽(AI)에게 손해다.
- 첨부파일 이름은 `options.resolveMedia(node)`로 주입받는다. background가
  `matchMediaToAttachment`를 물려주고, 못 찾으면 media `alt`와 확장자로 판단한다.

## 폴백

- ADF가 없는 이슈(Jira Server의 위키 마크업, 문자열 description)는 기존 평문
  `text`를 그대로 Markdown 자리에 쓴다. 구조는 못 살리지만 본문은 남는다.
- `markdown`은 `includeMarkdown: true`일 때만 응답에 실린다. Objectives 주입과
  Description 패널 호출은 지금과 같은 페이로드를 그대로 받는다.

## 오류 처리

| 상황 | 결과 |
|------|------|
| Fisheye 리뷰도 Jira 이슈도 아닌 페이지 | `popup.errors.copyUnsupportedPage` |
| 화면에서 이슈 키를 못 찾음 | `popup.errors.issueKeyNotFound` |
| Jira 경로 미설정 | `popup.errors.jiraUrlRequired` |
| Jira 미로그인 (`401`/`403`/로그인 HTML) | `popup.errors.loginRequired` |
| 본문 없음 | `popup.errors.descriptionNotFound` |
| 클립보드 쓰기 실패 | `popup.errors.copyFailed` |

성공하면 팝업을 닫지 않고 두 가지로 알린다.

1. 버튼 라벨을 `복사됨`으로 1.2초 바꾼다.
2. `FISHHOOK_SHOW_TOAST`로 **페이지 위에** `이슈 내용이 Markdown 형태로 클립보드에
   복사되었습니다.` 토스트를 띄운다. 버튼 라벨은 폭이 좁아 `복사됨`으로 짧게 두고,
   문장은 토스트가 맡는다. 300px 팝업에서 라벨만
   바뀌면 눈에 잘 띄지 않고, 팝업 안의 토스트는 팝업이 닫히면 같이 사라진다.
   content script의 기존 토스트를 그대로 쓰고, 그 CSS는 모든 http(s) 페이지에
   주입되므로 Jira 탭에서도 보인다. content script가 없는 탭이면 조용히 넘어간다 —
   복사 자체는 이미 끝났다.

오류는 기존대로 `alert`으로 알린다 — 여러 줄 안내가 작은 토스트에 들어가지 않는다.

## 구현 파일

```text
src/adf-markdown.js    # ADF -> Markdown, buildIssueMarkdown (background + popup + test 공용)
src/issue-key.js       # Jira 탭 URL -> 이슈 키, origin 비교 (popup + test 공용)
src/jira-adf-restore.js # buildDescriptionMarkdown — ADF -> Markdown 본문
src/jira-issue-parse.js # includeMarkdown 옵션 -> 응답 markdown (본문만)
content/fisheye-content.js  # FISHHOOK_GET_ISSUE_KEY 응답
popup/popup.js         # 진입 판별, fetch, 머리말 조립, 클립보드 쓰기
```

## 테스트

| 파일 | 범위 |
|------|------|
| `test/adf-markdown.test.js` | 노드·마크 매핑, 중첩 리스트, GFM 표, 병합 셀 펼침, 코드 펜스, media 자리표시자, 머리말 조립 |
| `test/issue-key.test.js` | Jira URL 형태별 키 추출, origin 불일치 거부 |
| `test/background-integration.test.js` | `includeMarkdown` on/off, ADF 없는 이슈의 text 폴백 |

팝업과 content script 배선은 자동 테스트가 없다. 아래 체크리스트로 확인한다.

## 수동 검증 체크리스트

- [ ] 새 설치에서는 팝업에 복사 버튼이 없고, 환경설정에서 켜면 나타난다
- [ ] Fisheye 리뷰 페이지 → 팝업 → `이슈 내용 Markdown 복사` → 버튼 라벨이 `복사됨`으로
      바뀌고 **페이지 위에** `이슈 내용이 Markdown 형태로 클립보드에 복사되었습니다.`
      토스트가 뜬다 (팝업을 닫아도 남아 있다)
- [ ] Jira Cloud 이슈 탭에서 복사해도 같은 문장의 페이지 토스트가 뜬다
- [ ] 붙여넣기 결과 첫 줄이 `# [KEY] 제목`, 다음 줄이 Jira URL, 그다음이 메타 줄
- [ ] Jira Cloud 이슈 페이지(`/browse/KEY`)에서도 같은 결과
- [ ] Jira 보드에서 이슈를 선택한 상태(`?selectedIssue=KEY`)에서도 동작
- [ ] TS 이슈가 연결된 이슈 → 메타 줄 끝에 `TS issue: TS-49787`이 붙고, 없으면 항목이 빠진다
- [ ] 표가 GFM 표로, 병합 셀은 같은 값이 반복되어 붙는다
- [ ] 코드블록이 ``` 펜스 + 언어로 붙는다
- [ ] 본문 이미지가 `![파일명](파일명)`, 동영상이 `[video: 파일명]`으로 붙는다
- [ ] 첨부파일 목록은 복사 결과에 **없다**
- [ ] 본문이 없는 이슈 → `(본문 없음)`
- [ ] Fisheye도 Jira도 아닌 페이지 → 안내 팝업, 클립보드 변경 없음
- [ ] Jira 미로그인 → 로그인 안내 팝업
- [ ] 언어를 영어로 바꾸면 버튼 라벨과 메타 라벨(`Type` / `Status`)이 영어로 붙는다
