# fishhook Objectives Icon Button Design

## 목적

Fisheye 리뷰 화면의 `Objectives` 라벨 우측에 FishHook 아이콘 버튼을 추가한다.
텍스트 라벨 없이 작은 아이콘 버튼으로 제공하고, 아이콘 로드에 실패하면
`내용 불러오기` 텍스트로 fallback한다.

버튼의 역할은 Fisheye 화면에서 찾은 Jira 내용을 Objectives 영역에 임시로 붙여 넣어 보여주는 것이다.

## 기준 동작

```text
Fisheye review page
  -> 저장된 Fisheye 경로 확인
  -> 현재 페이지가 저장된 Fisheye origin과 일치하는지 확인
  -> Objectives heading 탐색
  -> Objectives 라벨 우측에 icon button 추가
  -> icon button 클릭
  -> Jira issue key 추출
  -> Jira URL 설정 확인
  -> Jira 로그인 상태 확인
  -> Jira 내용 가져오기
  -> Objectives 영역에 Jira 내용 임시 표시
```

주입된 내용은 Fisheye 서버에 저장하지 않는다.
페이지 새로고침 또는 원본 보기 복원 시 기존 Objectives 내용으로 돌아간다.

저장된 Fisheye 경로가 없거나 현재 페이지가 저장된 Fisheye 경로와 다르면 아무 동작도 하지 않는다.
Jira 경로가 없으면 Objectives 삽입을 시도하지 않고 우측 하단 오류 팝업을 표시한다.
Jira에 로그인되어 있지 않으면 Objectives 삽입을 시도하지 않고 우측 하단 오류 팝업을 표시한다.

## 버튼 위치

버튼은 Objectives heading 내부에서 라벨 오른쪽에 배치한다.

예상 구조:

```text
Objectives [edit] [FishHook icon button]
```

Fisheye DOM 구조가 버전이나 화면 상태에 따라 다를 수 있으므로 다음 순서로 target을 찾는다.

1. `h4.overview-heading` 중 텍스트가 `Objectives`로 시작하는 heading
2. heading 주변에 `#objectives-markup`이 있는 heading
3. `a.edit-objectives`가 포함된 overview heading

저장된 Fisheye 경로와 현재 페이지가 일치하지만 Objectives heading/area를 찾지 못하면 console에 진단 로그를 남긴다.
저장된 Fisheye 경로가 없거나 다른 사이트에서는 로그를 남기지 않는다.

## 버튼 UI

버튼은 텍스트 없이 아이콘만 보여준다.
아이콘은 FishHook 확장 아이콘을 그대로 크게 넣지 않고, 작은 기능 아이콘처럼 보이게 한다.

권장 마크업:

```html
<button
  class="fishhook-objectives-button"
  type="button"
  aria-label="Jira 내용 불러오기"
  title="Jira 내용을 Objectives에 표시"
>
  <span class="fishhook-objectives-button__icon" aria-hidden="true"></span>
</button>
```

아이콘 구현 후보:

- CSS mask로 기존 `icons/icon512.png` 사용
- 아이콘 로드에 실패하면 기존처럼 `내용 불러오기` 텍스트 표시

초기 구현은 기존 확장 아이콘을 CSS mask로 사용한다.
mask 방식은 hover 시 아이콘 색상만 바꿀 수 있어, 버튼 배경이나 테두리를 추가하지 않아도 된다.

## 상태

버튼 상태:

```text
idle
busy
error
disabled
```

상태별 동작:

- `idle`: 클릭 가능
- `busy`: Jira 내용을 불러오는 중, 중복 클릭 방지
- `error`: 오류 토스트 표시 후 idle로 복귀
- `disabled`: Objectives target이 없거나 extension context가 유효하지 않음

busy 상태:

```html
aria-busy="true"
disabled
```

시각 표현:

- 아이콘 opacity 낮춤
- 작은 spinner 또는 회전 애니메이션 적용 가능
- 버튼 크기는 변하지 않아야 함

## 클릭 동작

클릭 시 순서:

```text
1. 기본 이벤트 차단
2. 이미 busy면 return
3. 버튼 busy 상태로 전환
4. 기존 우측 하단 패널이 있으면 닫기
5. 기존 Objectives injection이 있으면 원본 복원
6. Jira issue key 추출
7. Jira URL 설정 확인
8. Objectives 영역에 loading 상태 표시
9. background에 Jira 내용 fetch 요청
10. Jira 로그인/권한 상태 확인
11. Objectives 영역에 결과 표시
12. 버튼 idle 상태로 복귀
```

오류 시:

- Jira issue key를 찾지 못하면 토스트 표시
- Objectives 영역을 찾지 못하면 토스트 표시
- Jira URL이 설정되지 않았으면 우측 하단 오류 팝업 표시
- Jira에 로그인되어 있지 않으면 우측 하단 오류 팝업 표시
- Jira fetch 실패 시 우측 하단 오류 팝업 표시
- 버튼은 항상 idle 상태로 복귀

Jira 로그인 실패 문구:

```text
Jira에 로그인되어 있지 않습니다. Jira에 먼저 로그인한 뒤 다시 시도해 주세요.
```

### 로그인 안내 토스트 (액션 토스트) — 실험적 기능

> **이 절의 동작은 환경설정 `실험적 기능`(🧪)이 켜져 있을 때만 나타난다.** 기본값은
> 꺼짐이고, 꺼져 있으면 링크도 자동 재시도도 없이 `loginRequired` 문구만 뜨는 예전
> 토스트다. 저장 키와 목록 관리는
> [options-page-design.md](./options-page-design.md) "실험적 기능" 절 참고.

로그인 안내만은 문구를 읽고 끝나는 알림이 아니라 **바로 로그인하러 갈 수 있는
토스트**로 띄운다. 일반 토스트와 다른 점은 셋이다.

- `Jira 로그인 열기` 링크가 붙는다 — 새 탭(`target="_blank" rel="noopener noreferrer"`)
- **자동으로 사라지지 않는다.** 일반 오류 토스트의 5.2초는 알아채고 링크를 누르기에
  짧다. 닫기(`×`) 버튼으로만 닫는다
- `pointer-events: auto` — 일반 토스트는 `pointer-events: none`이라 클릭이 통하지 않는다

레이아웃은 2행 grid다. 문구와 버튼을 한 줄에 나란히 두면 버튼 라벨이 줄바꿈되지
않는 탓에 문구가 좁게 눌려 지저분하게 두세 줄로 쪼개진다. 문구가 가로폭을 다 쓰고
액션은 아랫줄 오른쪽에 둔다.

```text
+-----------------------------------+
| Jira에 로그인되어 있지 않습니다.      x |
| Jira에 먼저 로그인한 뒤 다시 시도해…    |
|                  [ Jira 로그인 열기 ] |
+-----------------------------------+
```

#### 로그인 후 돌아오면 자동으로 다시 불러온다

Jira 로그인 페이지는 브라우저를 **Jira 안으로만** 되돌려 보낼 수 있다(Cloud의
`continue` 파라미터는 Atlassian 도메인 전용). 그래서 링크를 누른 사용자는 새 탭의
Jira 이슈 화면에 남고, Fisheye 탭으로는 스스로 돌아와야 한다.

돌아오는 쪽에서 받아준다. 로그인 안내 토스트를 띄울 때 `visibilitychange`와
`focus`를 걸어두고, **탭이 다시 보이는 순간 fetch를 한 번 재시도한다.** 그때는 이미
쿠키가 세팅돼 있으므로 페이지 새로고침도 필요 없다. 성공하면 내용이 채워지면서
토스트도 사라진다.

- 이미 내용이 주입돼 있으면(사용자가 다른 경로로 불러왔으면) 재시도하지 않는다
- 재시도가 또 실패하면 `showFetchError`가 다시 토스트를 띄우고 재시도를 다시 건다
  — 아직 로그인하지 않은 사용자는 같은 안내를 그대로 본다
- 재시도가 진행 중이면 중복 실행하지 않는다(`loginRetryRunning`)
- 닫기(×)는 재시도 예약도 함께 취소한다 — 토스트를 닫은 건 그만두겠다는 뜻이다

그래서 링크가 있는 토스트의 문구는 `loginRequired`가 아니라 `loginRequiredReturn`을
쓴다 — "다시 시도해 주세요"가 아니라 **"돌아오면 자동으로 다시 불러옵니다"**가
실제 동작이다. 링크를 만들지 못한 경우에는 기존 `loginRequired` 문구를 그대로 쓴다.

**로드에 성공하면 이 토스트를 지운다.** 자동 렌더링이 계속 재시도하므로, 사용자가
새 탭에서 로그인하고 돌아오면 내용은 채워지는데 토스트만 남는다. 아이콘 클릭과 자동
렌더링, Description 패널 미리보기 모두 성공 시점에 `dismissToast()`를 부른다.
(실패가 이어지는 동안에는 지우지 않는다 — 재시도마다 토스트가 깜빡이게 된다.)

문구에는 `word-break: keep-all`을 준다. 기본값은 한국어를 `로그인되어`처럼 단어
중간에서 끊는다. 긴 URL·이슈 키가 넘치지 않도록 `overflow-wrap: anywhere`를 함께 둔다.
액션 토스트만 가로폭을 400px로 조금 넓힌다(일반 토스트는 360px).

링크 주소는 `content/toast-action.js`(`FishHookToastAction.resolveLoginUrl`)가 정한다.
**로그인 오류 판정 자체는 `fisheye-content.js`가 직접 한다** — 이 모듈이 로드되지
않아도 로그인 안내 문구는 그대로 뜨고 링크만 빠진다.

| 조건 | 링크 주소 |
|------|-----------|
| fetch 결과에 `issueUrl`이 있음 | 그 이슈 URL |
| 없음 | 설정된 Jira 경로 |
| 둘 다 `http(s)`가 아니거나 파싱 실패 | 링크 없음 (문구만 있는 일반 토스트) |

Jira는 미인증 브라우저를 자기 로그인 페이지로 보냈다가 원래 주소로 되돌려주므로,
`/login.jsp` 같은 경로를 추측하지 않고 이슈 URL을 그대로 연다.

`javascript:`·`data:` 같은 스킴은 열지 않는다 — 이 URL은 그대로 `href`에 들어가고
기본 경로는 사용자 설정값에서 온다.

## 이슈 메타 줄

이슈 타입 · 상태 · Fix versions · Affects versions · TS 이슈를 한 줄로 보여준다.
마크업은 `content/issue-meta.js`(`FishHookIssueMeta.buildSegments`)가 만들고,
**Objectives 주입 배너와 우측 하단 Description 패널이 같은 빌더를 쓴다.**

- 이슈 타입 / 상태: 값이 없으면 세그먼트 자체를 그리지 않는다
- Fix / Affects versions: 값이 없어도 `-` 자리표시자로 항상 자리를 지킨다
- TS 이슈: Cloud 커스텀 필드 `customfield_10353`(`On-premise TS Issue`)에 값이 있을 때만
  그린다. 버전과 달리 **없는 게 정상**이라 `-` 자리표시자를 두지 않고 그룹째 뺀다
- 상태 lozenge 색은 `statusCategory.key`(`new` / `indeterminate` / `done`)로 정한다.
  상태 **이름**은 Jira 인스턴스마다 번역이 달라 색 판단에 쓰지 않는다
- 불러오는 중이거나 fetch 실패로 필드가 하나도 없으면(`hasFields`) 줄을 감춘다.
  그렇지 않으면 `-`만 두 개 뜬 줄이 남는다

줄 배치는 화면마다 다르다. 배너는 이슈 키부터 `원본 보기`까지 한 줄로 이어 붙이고,
패널은 폭이 좁아 **상태 다음에서 줄을 바꾼다** — 타입·상태가 첫 줄, 버전 그룹이
둘째 줄이다. 그래서 `buildEntries`는 각 항목에 `group`(`issue` / `versions`)을
달아 주고, 패널이 그 값으로 줄을 나눈다.

버전 태그는 릴리스 리포트로 링크되며(`projects/{KEY}/versions/{id}/...`),
id가 없으면 링크 없는 태그로 그린다.

TS 이슈 태그는 Affects versions 오른쪽(패널에서는 같은 둘째 줄)에 붙고,
`/browse/{KEY}`로 링크된다. 링크의 기준 경로는 환경설정의 **TS JIRA 경로**
(`fishhook.tsJiraBaseUrl`)이고, 비어 있으면 Jira 경로로 떨어진다
([options-page-design.md](./options-page-design.md) "TS JIRA 경로" 절).
버전 태그와 헷갈리지 않도록 **보라색**
(`.fishhook-version-tag--ts`)으로 그린다. 필드는 자유 입력이라 `TS-1, TS-2`처럼
여러 개가 적혀 있으면 키 형식(`PROJ-123`)에 맞는 것만 골라 각각 태그로 만든다.

## Jira 링크

별도의 "Jira로 이동" 버튼은 두지 않는다. Jira로 가는 링크는 **이슈 키 자체**다.

- Objectives 주입 배너: 좌측 이슈 키(`GS-12345`)가 `<a>`이며 새 탭으로 이슈를 연다
- 우측 하단 Description 패널: 헤더의 이슈 키(`.fishhook-desc-panel__source`)가 링크
  — 불러오는 중이거나 실패한 상태에서는 이슈 키가 아니므로 링크를 걸지 않는다

`openJira` 메시지는 라벨이 아니라 이 링크의 `title`(툴팁)로 쓴다.

## i18n

런타임이 읽는 문구는 `src/i18n/i18n.js`의 인라인 메시지 객체에 있다.
`src/i18n/{locale}.yml`은 참조용 사본이므로 **yml만 고치면 화면이 바뀌지 않는다**
(AGENTS.md 참고).

키:

```yml
objectives:
  loadAriaLabel: Jira 내용 불러오기
  loadTitle: Jira 내용을 Objectives에 표시
  loading: Jira 내용을 불러오는 중입니다.
  restore: 원본 보기
  previewBanner: Jira 내용 미리보기
  openJira: Jira 열기
  jiraUrlRequired: Jira 경로가 설정되어 있지 않습니다. 환경설정에서 Jira 경로를 먼저 입력해 주세요.
  loginRequired: Jira에 로그인되어 있지 않습니다. Jira에 먼저 로그인한 뒤 다시 시도해 주세요.
  loginRequiredReturn: Jira에 로그인되어 있지 않습니다. 로그인한 뒤 이 탭으로 돌아오면 자동으로 다시 불러옵니다.
  loginRequiredAction: Jira 로그인 열기
  jiraUnreachable: Jira({host})에 연결하지 못했습니다. 환경설정의 Jira 경로와 VPN·네트워크 연결을 확인해 주세요.
  issueNotFound: '{key} 이슈를 Jira에서 찾을 수 없거나 볼 권한이 없습니다.'
  toastCloseAria: 알림 닫기
  issueKeyNotFound: Fisheye 화면에서 Jira 이슈 키를 찾지 못했습니다.
  targetNotFound: Objectives 영역을 찾지 못했습니다.
  loadFailed: Jira 내용을 불러오지 못했습니다.
```

영어:

```yml
objectives:
  loadAriaLabel: Load Jira content
  loadTitle: Show Jira content in Objectives
  loading: Loading Jira content.
  restore: View original
  previewBanner: Jira content preview
  openJira: Open Jira
  jiraUrlRequired: The Jira URL is not set. Add the Jira URL in settings first.
  loginRequired: You are not logged in to Jira. Log in to Jira first, then try again.
  loginRequiredReturn: You are not logged in to Jira. Log in, then come back to this tab — it reloads by itself.
  loginRequiredAction: Open Jira login
  jiraUnreachable: Could not reach Jira ({host}). Check the Jira URL in settings and your VPN/network connection.
  issueNotFound: Jira has no issue {key}, or your account cannot see it.
  toastCloseAria: Dismiss notification
  issueKeyNotFound: Could not find a Jira issue key on this Fisheye page.
  targetNotFound: Could not find the Objectives area.
  loadFailed: Could not load Jira content.
```

## 권한 방향

현재 `manifest.json`은 아래 host permission을 사용한다.

```json
{
  "host_permissions": ["http://*/*", "https://*/*"]
}
```

Jira REST API fetch와 첨부파일 blob 로드 모두 이 권한 + 브라우저 Jira 세션(`credentials: 'include'`)에 의존한다.
content script는 `FISHHOOK_FETCH_JIRA_CONTENT` 메시지로 issue key를 전달하고, background는 저장된 Jira URL로 Jira REST API를 호출한다.

메시지 필드:

```text
type: FISHHOOK_FETCH_JIRA_CONTENT
issueKey: KEY-123
includeVideo: true | false   // 미리보기는 false, Objectives는 true(기본)
```

### fetch 실패 코드

`3` → `2` → `latest` 순으로 시도하고, 결과에 따라 아래 코드를 돌려준다.

| 상황 | 코드 | 화면 |
|------|------|------|
| `401`, `403`, 또는 JSON이 아닌 로그인 HTML | `JIRA_LOGIN_REQUIRED` | 로그인 안내 액션 토스트 |
| **세 버전 모두 `fetch`가 예외** (연결 거부, DNS 실패, VPN 끊김, 잘못된 호스트) | `JIRA_UNREACHABLE` | `Jira({host})에 연결하지 못했습니다…` |
| `404` + 세션 없음 | `JIRA_LOGIN_REQUIRED` | 로그인 안내 액션 토스트 |
| `404` + 세션 살아 있음 | `JIRA_ISSUE_NOT_FOUND` | `{key} 이슈를 Jira에서 찾을 수 없거나 볼 권한이 없습니다.` |
| 그 밖에 서버는 응답했지만 본문을 얻지 못함 | `DESCRIPTION_NOT_FOUND` | `Jira 내용을 불러오지 못했습니다.` |

### 404는 그 자체로 결론이 아니다

**Jira Cloud는 로그인하지 않은 REST 요청에 `401`이 아니라 `404`를 준다.** 이슈의
존재 여부를 감추기 위해 "없거나 권한이 없음"으로 뭉뚱그리기 때문이다
(`jira.example.com` 같은 Cloud 인스턴스가 여기 해당한다. 브라우저로 열면
`id.atlassian.com/login?continue=…`으로 넘어간다).

그래서 세 버전 중 하나라도 `404`를 받았으면 `${jiraBaseUrl}/rest/api/{version}/myself`로
**세션을 한 번 확인한 뒤** 코드를 정한다.

| `myself` 응답 | 판정 |
|---------------|------|
| `401` / `403`, 또는 JSON이 아닌 HTML(로그인 페이지) | `anonymous` → `JIRA_LOGIN_REQUIRED` |
| 계정 JSON | `active` → `JIRA_ISSUE_NOT_FOUND` |
| 세 버전 모두 응답 없음 | `unknown` → 기존대로 `DESCRIPTION_NOT_FOUND` |

`404`가 아닌 실패(500 등)에서는 이 확인을 하지 않는다 — 요청이 한 번 더 나갈 이유가 없다.

`fetch`는 **응답을 아예 받지 못했을 때만** 예외를 던진다. 그래서 연결 실패와
"이슈는 있는데 본문이 없음"은 다른 코드다 — 예전에는 둘 다
`DESCRIPTION_NOT_FOUND`로 뭉개져서, 접속이 안 되는 상황에도 본문 문제처럼 보였다.
한 버전만 예외이고 다른 버전이 응답했다면 연결은 되는 것이므로 `JIRA_UNREACHABLE`이
아니다. `test/jira-fetch-errors.test.js`가 이 구분을 고정한다.

`{host}`는 토스트를 띄우는 쪽에서 이슈 URL(없으면 설정된 Jira 경로)의 호스트로
치환한다.

service worker 콘솔의 두 로그(`Jira API returned non-ok status.`,
`Jira fetch failed.`)에는 **요청한 이슈 키와 API URL이 함께 찍힌다.** 상태 코드만으로는
경로가 잘못된 것인지 이슈가 없는 것인지 구분되지 않기 때문이다. 특히 `404`가 세 버전
모두에서 나오면 이 URL을 직접 열어 확인한다.

Objectives에 표시되는 **동영상**은 `media-loader.js`가 background(`FISHHOOK_FETCH_JIRA_ATTACHMENT`)를 통해 Jira 첨부파일을 fetch한 뒤 blob URL로 재생한다.
**이미지**는 `<img src>`로 Jira URL을 직접 표시하며, 클릭 시 `image-lightbox.js`로 전체화면 확대한다.
Description 미리보기 패널에서는 동영상을 `[VIDEO]` placeholder로만 표시한다.
자세한 내용은 [jira-media-handling.md](./jira-media-handling.md)를 참고한다.

## 활성화 조건

Objectives 아이콘 버튼은 환경설정에 저장된 Fisheye 경로에서만 활성화된다.

조건:

```text
saved fishhook.fisheyeBaseUrl exists
current window.location.origin === saved Fisheye origin
```

예:

```text
saved: https://fisheye.<domain>.com
current: https://fisheye.<domain>.com/cru/...
-> active

saved: https://fisheye.<domain>.com
current: https://jira.<domain>.com/browse/KEY-123
-> inactive
```

비활성 조건:

- Fisheye 경로가 저장되지 않음
- 현재 페이지가 저장된 Fisheye origin과 다름
- Chrome storage를 읽을 수 없음
- Jira 경로가 저장되지 않은 상태에서는 버튼 클릭 시 우측 하단 오류 팝업만 표시

정의된 Fisheye 페이지에서 Objectives를 못 찾는 경우:

```text
console.info("[fishhook][fisheye]", "Configured Fisheye page matched, but the Objectives heading/area was not found.", ...)
```

## 자동 렌더링 (옵션)

버튼을 누르지 않아도 Objectives에 Jira 내용을 표시하는 옵션이다. 환경설정의
**Jira 자동 렌더링** 토글로 켠다.

```text
fishhook.autoLoadObjectives   # 기본값 false
```

동작 규칙:

- 활성 조건은 아이콘 버튼과 같다 (저장된 Fisheye origin + `/cru/` 페이지).
- **아이콘 버튼은 항상 제공된다.** 표시 여부를 정하는 설정은 없다
  (`fishhook.showObjectivesButton`은 0.15.0에서 제거했다).
- 자동 렌더링이 켜져 있는 동안 **주입된 상태에서는 아이콘 버튼을 숨긴다.** 이미 Jira
  내용이 떠 있어 버튼이 할 일이 없기 때문이다. `원본 보기`로 원본을 되돌리면 버튼이
  다시 나타난다(`shouldShowObjectivesButton`). 자동 렌더링이 꺼져 있으면 주입 여부와
  상관없이 지금처럼 계속 보인다.
- Objectives 영역(`#objectives-markup`)이 늦게 렌더되는 화면이 있어서, 찾을 때까지
  0.5초 간격으로 최대 40회(약 20초) 재시도한 뒤 포기한다.
- 페이지당 **한 번만** 실행한다. 자동 렌더링 후 `원본 보기`로 되돌리면 다시 주입하지
  않는다. 사용자가 먼저 아이콘 버튼을 눌러 주입했으면 자동 렌더링은 건너뛴다.
- 자동 렌더링이 조용히 넘어가는 경우 (토스트 없이 `console.info` 로그만 남긴다):
  - Jira 경로 미설정
  - 화면에서 Jira 이슈 키를 찾지 못함

  리뷰를 열 때마다 같은 토스트가 뜨는 것을 막기 위한 예외다. fetch 실패(미로그인,
  네트워크 오류)는 아이콘 버튼과 같이 토스트로 알린다.
- 토글을 끄면 이후 페이지에서 자동 렌더링을 하지 않는다. 이미 주입된 화면은
  그대로 두고, 새로고침하면 원본으로 돌아간다.

## 구현 파일

```text
content/fisheye-content.js     # 이슈 키 추출, 버튼 삽입/상태, Objectives 주입/복원, 토스트
content/fisheye-content.css    # 버튼·주입 영역·미디어·인라인 코드 스타일
content/toast-action.js        # 로그인 안내 토스트의 링크 노출 여부와 주소 결정 (DOM 접근 없음)
content/description-renderer.js
content/media-loader.js
content/image-lightbox.js
content/desc-panel.js
content/desc-panel.css
```

빌드 도구 없는 일반 JavaScript 구조라 별도 모듈로 쪼개지 않고 `fisheye-content.js`
하나에 issue key 추출·Objectives 버튼·주입·토스트를 함께 둔다.

`description-renderer.js`는 Jira HTML 후처리를 담당한다.
`media-loader.js`는 **동영상** 첨부파일만 background fetch로 blob URL에 연결한다. **이미지**는 `<img src>` 직접 로드로 표시한다.
`image-lightbox.js`는 미리보기 영역 이미지 클릭 시 전체화면 확대를 제공한다.
`fisheye-content.js`는 issue key 추출, Jira fetch 요청, Objectives 삽입, Description 미리보기 패널 진입점을 담당한다.

후처리 범위:

- Jira rendered description HTML sanitize
- 코드 블록을 Fisheye 스타일 code panel로 변환
- 인라인 코드: `` `...` `` / `{{...}}` → `<code class="wiki-inline-code">`, Jira `<tt>`·`<code>`·`<kbd>` 통일, Cloud Jira 스타일 CSS 적용
- table에 `wiki-table` 스타일 적용
- blob 이미지 → `[image: 파일명]` placeholder
- Jira error span(`^` + media id) / ADF media → 첨부파일 매칭 후 `<img>`, `<video>`, `[VIDEO]` 또는 `[media: ...]`
- `^` 패턴이 없는 error span(예: `[abc0-]`) → 원문 텍스트 유지
- list/table/code block이 Fisheye CSS에 의해 숨겨지지 않도록 class와 CSS 보정

미디어 처리 상세는 [jira-media-handling.md](./jira-media-handling.md)를 참고한다.

## CSS 원칙

- 버튼 크기는 Fisheye heading 높이에 맞춘다.
- 주변 Fisheye edit link와 시각적으로 충돌하지 않는다.
- 텍스트가 없으므로 `aria-label`과 `title`은 필수다.
- 기본 상태에서는 테두리와 배경을 표시하지 않는다.
- hover 상태에서는 아이콘 색상만 primary 색상으로 바꾼다.
- focus 상태는 접근성을 위해 outline만 표시한다.
- 버튼 삽입으로 heading 줄높이가 흔들리지 않아야 한다.

예상 스타일:

```css
.fishhook-objectives-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  margin-left: 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #5e6c84;
  cursor: pointer;
}

.fishhook-objectives-button:hover {
  color: rgb(120, 182, 0);
}

.fishhook-objectives-button:focus-visible {
  outline: 2px solid rgba(120, 182, 0, 0.45);
  outline-offset: 2px;
}
```

## 완료 기준

- Fisheye Objectives 라벨 우측에 FishHook 아이콘 버튼이 표시된다.
- 버튼은 환경설정에 저장된 Fisheye 경로와 현재 페이지 origin이 일치할 때만 표시된다.
- 저장된 Fisheye 경로가 없거나 다른 페이지에서는 동작하지 않는다.
- 정의된 Fisheye 페이지에서 Objectives를 못 찾으면 console에 진단 로그가 남는다.
- 버튼 텍스트 `내용 불러오기`는 화면에 노출되지 않는다.
- 아이콘을 찾지 못하면 `내용 불러오기` 텍스트로 fallback된다.
- 기본 버튼에는 테두리와 배경이 없다.
- hover 시 아이콘 색상만 변경된다.
- 버튼에는 `aria-label`과 `title`이 있다.
- 버튼 클릭 시 Jira 내용 로딩이 시작된다.
- 로딩 중 중복 클릭이 방지된다.
- Jira URL이 없으면 우측 하단 오류 팝업이 표시된다.
- Jira에 로그인되어 있지 않으면 우측 하단 오류 팝업이 표시된다.
- Jira에 로그인되어 있는 경우에만 Objectives에 내용이 붙여 넣어진다.
- Objectives에서 Jira 동영상 첨부가 `<video controls>`로 재생된다.
- Description 미리보기 패널에서 동영상은 `[VIDEO]` placeholder로만 표시된다.
- 실패 시 토스트 또는 Objectives 영역에 오류가 표시된다.
- 기존 Objectives 내용을 복원할 수 있다.
- 한국어/영어 문구가 i18n에 준비된다.

## 수동 검증 체크리스트

- [ ] 저장된 Fisheye 리뷰 페이지 → Objectives 라벨 우측에 아이콘 버튼 표시
- [ ] edit link가 있으면 그 오른쪽에 붙고, heading 줄높이가 흔들리지 않음
- [ ] 페이지 전환/재렌더 후에도 버튼이 중복 삽입되지 않음
- [ ] 다른 사이트(Jira 등) → 버튼 없음, console 로그 없음
- [ ] Objectives heading 없는 Fisheye 페이지 → console.info 진단 로그
- [ ] 클릭 → busy(중복 클릭 차단) → 내용 표시 → idle 복귀
- [ ] hover 시 아이콘 색만 변경, 기본 상태에 테두리·배경 없음
- [ ] 키보드 focus → outline 표시
- [ ] Jira URL 미설정 → 우측 하단 오류 팝업, Objectives 미변경
- [ ] Jira 미로그인 → 로그인 안내 팝업, Objectives 미변경
- [ ] **환경설정에서 `실험적 기능`을 켠 상태로** 확인한다 (꺼져 있으면 아래 항목은
      전부 예전 토스트 동작이 정답이다)
- [ ] 그 팝업 문구가 `Jira 내용을 불러오지 못했습니다`가 아니라 로그인 안내다
- [ ] 그 팝업에 `Jira 로그인 열기` 링크와 닫기(×) 버튼이 보인다
- [ ] 문구가 가로폭을 다 쓰고, 링크는 아랫줄 오른쪽에 있다 (문구 옆이 아니다)
- [ ] 한국어 문구가 단어 중간에서 끊기지 않는다
- [ ] 브라우저 창을 좁혀도 토스트가 화면 밖으로 나가지 않는다
- [ ] 링크 클릭 → 새 탭에서 해당 Jira 이슈(미로그인이면 Jira 로그인 화면)가 열린다
- [ ] 5초 넘게 두어도 팝업이 사라지지 않는다 (닫기 버튼으로만 닫힌다)
- [ ] 닫은 뒤 다시 아이콘을 눌러 실패하면 팝업이 다시 뜬다
- [ ] 로그인 후 아이콘을 다시 누르면 내용이 정상 표시되고, **토스트가 사라진다**
- [ ] 자동 렌더링이 켜진 상태에서 새 탭 로그인 후 돌아오면, 내용이 채워지는 시점에
      토스트도 함께 사라진다
- [ ] **자동 렌더링이 꺼져 있어도** 링크로 로그인한 뒤 Fisheye 탭으로 돌아오면
      클릭 없이 내용이 채워지고 토스트가 사라진다
- [ ] 로그인하지 않은 채 탭만 왔다 갔다 하면 같은 토스트가 계속 남아 있다
- [ ] 토스트를 닫은 뒤 탭을 다시 보면 자동 재시도가 일어나지 않는다
- [ ] 링크가 있는 토스트 문구가 `…돌아오면 자동으로 다시 불러옵니다`다
- [ ] Description 패널을 열어 내용이 정상 표시되어도 토스트가 사라진다
- [ ] 다른 오류(이슈 키 없음 등) 토스트는 예전처럼 링크 없이 자동으로 사라진다
- [ ] Jira 경로를 접속 불가 주소로 바꾸고 아이콘 클릭 → `Jira(호스트)에 연결하지
      못했습니다` 토스트 (본문 없음 문구가 아니다)
- [ ] service worker 콘솔에 `Jira fetch failed.`가 세 버전 모두 찍히고, 각 줄에
      `issueKey`와 `apiUrl`이 함께 보인다
- [ ] 툴바 팝업의 복사 기능도 같은 상황에서 연결 실패 문구를 보여준다
- [ ] **Jira Cloud에서 로그아웃한 채로 아이콘 클릭** → 로그인 안내 액션 토스트
      (`불러오지 못했습니다`가 아니다). service worker 콘솔에 `404` 세 줄 뒤
      `myself` 요청이 이어진다
- [ ] 로그인한 상태로 존재하지 않는 이슈 키의 리뷰 → `… 찾을 수 없거나 볼 권한이 없습니다`
- [ ] 로그인 후 다시 클릭 → 정상 표시 (세션 확인이 캐시되지 않는다)
- [ ] 이슈 키 없는 리뷰 → 토스트
- [ ] 제목에 이슈 키가 없고 Objectives에 저장된 Jira의 이슈 URL(링크 또는 평문)이 있는 리뷰 → 그 이슈 내용이 표시된다
- [ ] 위 리뷰에서 미리보기 패널·Markdown 복사도 같은 이슈를 쓴다
- [ ] Objectives에 다른 호스트(TS JIRA 등)의 이슈 URL만 있는 리뷰 → 이슈 키 없음 토스트
- [ ] 제목에 키가 있고 본문에 다른 이슈 URL이 있는 리뷰 → 제목의 키가 우선한다
- [ ] 본문 URL로 내용을 표시한 뒤 다시 버튼 클릭 → 같은 이슈를 다시 불러온다 (주입된 Jira 본문의 링크로 바뀌지 않는다)
- [ ] 내용 표시 후 `원본 보기` → 원본 Objectives 복원
- [ ] 배너에 이슈 타입 · 상태 · Fix versions · Affects versions가 한 줄로 보인다
- [ ] TS 이슈가 연결된 이슈 → Affects versions 옆에 보라색 `TS-49787` 태그가 보인다
- [ ] 그 태그 클릭 → 새 탭으로 `/browse/TS-49787` 열림
- [ ] TS JIRA 경로를 설정한 상태 → 태그가 그 경로의 `/browse/TS-49787`로 열림
- [ ] TS JIRA 경로가 비어 있으면 → 태그가 Jira 경로의 `/browse/TS-49787`로 열림
- [ ] TS 이슈가 없는 이슈 → `TS issue` 라벨과 태그가 아예 보이지 않는다 (`-`도 없음)
- [ ] Description 패널에도 같은 메타 줄이 헤더 아래에 보인다
- [ ] 패널에서는 타입·상태 다음에 줄이 바뀌고, 버전 두 그룹이 아랫줄에 온다
- [ ] 배너는 여전히 한 줄로 이어진다 (패널만 줄바꿈)
- [ ] 상태 lozenge 색이 진행 상태(할 일 / 진행 중 / 완료)에 따라 달라진다
- [ ] 불러오는 중 / Jira 미로그인 → 패널 메타 줄이 아예 보이지 않는다
- [ ] 버전이 없는 이슈 → 두 그룹 모두 `-` 표시
- [ ] 배너에 "Jira로 이동" 버튼이 없다
- [ ] 배너의 이슈 키 클릭 → 새 탭으로 Jira 이슈 열림, hover 시 밑줄
- [ ] Description 패널 헤더의 이슈 키 클릭 → 새 탭으로 Jira 이슈 열림
- [ ] 패널이 불러오는 중 / 실패 상태일 때는 헤더 문구가 링크가 아니다
- [ ] 패널 하단에 초록색 Jira 버튼 영역이 남아 있지 않다
- [ ] `Jira 자동 렌더링` 기본값 꺼짐 → 리뷰 페이지를 열어도 Objectives가 그대로다
- [ ] 토글 켬 후 리뷰 페이지 새로고침 → 클릭 없이 Jira 내용이 표시된다
- [ ] 자동 렌더링된 화면에서 `원본 보기` → 원본 복원, 다시 주입되지 않는다
- [ ] 자동 렌더링으로 주입된 상태 → Objectives 라벨 옆 물고기 아이콘이 보이지 않는다
- [ ] 그 상태에서 `원본 보기` → 아이콘이 다시 나타나고, 눌러서 재주입할 수 있다
- [ ] 자동 렌더링이 꺼진 상태에서 아이콘으로 주입 → 아이콘은 계속 보인다
- [ ] 환경설정에 Objectives 버튼 표시 토글이 없다 (버튼은 항상 제공)
- [ ] Jira 경로 미설정 / 이슈 키 없는 리뷰 → 토스트 없이 console.info 로그만 남는다
- [ ] Jira 미로그인 상태 → 자동 렌더링에서도 로그인 안내 토스트가 뜬다 (링크 포함)
- [ ] Fisheye가 아닌 페이지 → 자동 렌더링 시도 없음
- [ ] 새로고침 → 원본 Objectives (서버에 저장되지 않음)
