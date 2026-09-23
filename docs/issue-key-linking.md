# Fisheye 화면의 이슈 키 링크

Fisheye 화면에 적힌 `GS-12345` 형태의 Jira 이슈 키에 링크를 건다. 구현은
`content/issue-link.js`(전역 `FishHookIssueLink`), 스타일은
`content/fisheye-content.css`의 `.fishhook-issue-link`, 초기화는
`content/fisheye-content.js`의 `initIssueLinkFeature()`다.

## 왜 필요한가

Fisheye가 이슈 키를 링크로 바꾸는 것은 서버 쪽 **Application Link(JIRA 연동)**
기능이다. Fisheye **서버**가 Jira에 물어보는 구조라서, Cloud Jira와 연결이
끊겨 있으면 브라우저가 Jira에 로그인되어 있든 말든 링크가 죽고 툴팁에
`Authenticate to see this issue`가 뜬다. 브라우저 세션으로는 고칠 수 없다.

그래서 이 기능은 Fisheye가 무엇으로 해석했는지 무시하고, 설정된
`fishhook.jiraBaseUrl`을 기준으로 직접 `/browse/{KEY}` 주소를 만든다.

## 무엇을 하는가

두 가지를 한다.

1. **평문 이슈 키 감싸기** — 텍스트 노드 안의 `GS-12345`를
   `<a class="fishhook-issue-link">`로 감싼다.
2. **죽은 앵커 교체** — Fisheye가 이미 `<a>`로 그려 둔 이슈 링크는 감싸는 대신
   **새 `<a>` 노드로 통째로 갈아끼운다**. 원래 텍스트는 그대로 두고, 주소는 설정된
   Jira의 `/browse/{KEY}`, 툴팁은 `Jira로 이동 (GS-12345)`가 된다.

앵커 갈아끼우기는 **현재 `href`가 설정된 Jira와 다른 origin일 때만** 한다.
이미 올바른 Jira를 가리키는 링크(Application Link가 정상인 Fisheye)는 건드리지
않는다.

두 경우 모두 `target="_blank"`, `rel="noopener noreferrer"`가 붙는다.

## Fisheye의 클릭 핸들러를 끊는다

`href`만 고치면 **링크를 눌렀을 때 `Authenticate to see this issue` 팝업이 그대로
뜬다.** Fisheye가 자기 이슈 링크와 리뷰 목록 행에 클릭 핸들러를 걸어 두었고, 주소를
바꿔도 그 핸들러는 남아 있기 때문이다. 두 가지로 막는다.

- **노드 교체** — 속성만 고치지 않고 새 `<a>`로 바꾼다. 그러면 그 노드에 직접
  걸린 리스너가 사라지고, Fisheye가 위임 핸들러에서 선택자로 잡는 원래 클래스
  이름도 함께 사라진다. 그 문구를 담고 있던 `title` 속성도 같이 없어진다.
- **이벤트 전파 차단** — 우리가 만든 링크는 `mousedown`/`click`에서
  `stopPropagation()`을 한다. 부모 행에 걸린 위임 핸들러까지 막기 위해서다.
  `preventDefault()`는 하지 않으므로 기본 동작(우리 `href`를 새 탭으로)은 그대로다.

## 어디에 적용되는가

Objectives 아이콘 버튼과 달리 **`/cru/` 리뷰 페이지로 제한하지 않는다.** 설정된
Fisheye origin과 현재 origin이 같으면 모든 페이지에서 동작한다 — 리뷰 제목,
리뷰 본문과 코멘트, 대시보드, `My reviews` 목록의 타이틀이 모두 대상이다.

**Fisheye 컨테이너 선택자를 나열하지 않고 제외 목록으로 범위를 잡는다.** 리뷰
제목·코멘트·대시보드 테이블의 클래스 이름은 Fisheye 버전마다 달라서, 선택자를
하나 놓치면 아무 일도 일어나지 않고 조용히 끝난다. 반대로 코드가 담긴 서브트리만
막으면 실제로 곤란한 경우(diff 본문에 있는 `GS-123` 비슷한 문자열)를 정확히
집어낼 수 있다.

건너뛰는 서브트리:

| 기준 | 값 |
|------|-----|
| 태그 | `A` `PRE` `CODE` `KBD` `SAMP` `TEXTAREA` `INPUT` `SELECT` `OPTION` `BUTTON` `SCRIPT` `STYLE` `NOSCRIPT` `SVG` `CANVAS` `TEMPLATE` |
| `class`/`id` 부분 문자열 | `diff` `code` `source` `syntax` `crucible-source` `fishhook` |
| 기타 | `isContentEditable`인 요소 |

`A`가 제외 목록에 있는 것은 이미 링크인 텍스트를 이중으로 감싸지 않기 위해서다 —
앵커는 위 2번 경로가 따로 처리한다. `fishhook`이 있는 것은 주입된 Jira 본문이
자기 링크를 이미 갖고 있기 때문이다.

## 이슈 키로 인정하는 모양

**대시 앞은 영문 대문자 정확히 두 글자, 뒤는 숫자.** 숫자는 자리 수 제한이 없다
(이슈 번호이므로 계속 늘어난다).

```text
/\b([A-Z]{2}-\d+)\b/     평문 스캔 (대문자만)
/^[A-Z]{2}-\d+$/          앵커 텍스트 전체 일치
```

| 예 | 결과 |
|----|------|
| `GS-42`, `TS-7`, `GS-1234567890` | 링크 |
| `UTF-8`, `SHA-256`, `ISO-8601`, `CVE-2024` | **링크 안 함** (앞이 세 글자 이상) |
| `G-1`, `G1-1`, `GS-12a`, `GS12345` | 링크 안 함 |
| `gs-123` | 평문에서는 링크 안 함 (스캔 정규식에 `i` 플래그가 없다) |

**두 글자로 못 박은 것이 핵심이다.** 앞을 `[A-Z][A-Z0-9]+`로 느슨하게 두면
`UTF-8`, `SHA-256`, `ISO-8601` 같은 약어가 전부 이슈 키 모양이 되어 링크가 걸린다.
리뷰 제목과 코멘트에 실제로 자주 나오는 문자열이다. 여기 프로젝트 키는 모두 두
글자라 좁혀도 잃는 것이 없다.

**Jira에 존재하는 이슈인지는 확인하지 않는다.** 모양만 본다 — 화면 하나에 키가
수십 개씩 나오는 목록에서 존재 확인을 하려면 그만큼 요청을 보내야 한다. 없는
번호를 눌렀을 때는 Jira가 자기 화면에서 알려준다.

이 규칙은 `content/issue-link.js`가 정하고, `content/fisheye-content.js`와
`src/issue-key.js`(툴바 팝업의 URL 파싱)도 같은 모양을 쓴다.

### 리뷰 제목은 맨 앞의 키만 본다

리뷰 제목에서 이슈 키를 뽑을 때는 **제목 맨 앞에 있는 것만** 인정한다
(`pickIssueKeyAtStart()`). 뒤에 나오는 키는 참조일 뿐이다.

| 제목 | 뽑는 키 |
|------|---------|
| `GS-99 로그인 오류 수정` | `GS-99` |
| `RGS-10: GS-99 수정` | `GS-99` (앞의 리뷰 키는 넘어간다) |
| `GS-99 수정 (GS-12 후속)` | `GS-99` |
| `로그인 오류 GS-99 수정` | 없음 |

`.title-content`, `h1`, `.review-title` 같은 **제목 요소는 전부 이 규칙**을 쓰고,
못 찾으면 그냥 포기한다. 제목 전체를 훑는 예전 방식은 `GS-99 (GS-12 후속)`에서
엉뚱한 쪽을 집을 수 있었다. `document.title`만 예외로 마지막 수단이라 맨 앞에서
못 찾으면 전체를 훑는다 — 리뷰 제목 요소가 아니기 때문이다.

리뷰 키 `CR-9`는 두 글자 규칙을 통과하므로 따로 걸러낸다(`REVIEW_KEY_RE`).
`RGS-1234`는 세 글자라 모양 검사에서 이미 떨어진다. `RGS-10: GS-99 수정` 같은
제목에서는 `GS-99`만 링크된다.

## 링크에 남는 이슈 키

만들어진 앵커에는 `data-fishhook-issue-key="GS-12345"`가 붙는다.
[이슈 키 호버카드](./issue-hovercard.md)가 여기서 키를 읽는다 — 죽은 앵커를
갈아끼운 경우 링크 텍스트가 리뷰 제목 전체라서 텍스트로는 키를 되찾을 수 없다.

이미 설정된 Jira를 가리키는 올바른 앵커는 갈아끼우지 않으므로 이 속성이 없다.
호버카드는 그런 링크의 키를 `href`에서 읽는다(`issueKeyFromJiraHref()`).

## 동적으로 그려지는 목록

대시보드 스트림과 코멘트 목록은 ajax로 다시 그려진다. `MutationObserver`가
`document.documentElement`를 보고 있다가 **새로 들어온 노드만** 200ms 디바운스로
다시 훑는다. 페이지 전체를 다시 훑지 않는다.

우리가 만든 앵커는 `.fishhook-issue-link`라서 위 제외 목록의 `fishhook`에 걸린다.
그래서 observer가 자기 변경으로 다시 깨어나도 루프가 생기지 않는다. 갈아끼운
앵커에는 `data-fishhook-issue-link="rewritten"`이 붙어 재처리되지 않는다.

## 모양

**쉬는 상태에서는 아무것도 칠하지 않는다.** 색, 굵기, 밑줄은 전부 Fisheye 원본
규칙이 정한다 — 링크가 걸린 키는 그 자리에 원래 있던 텍스트나 링크와 똑같이
보인다. 확장이 자신을 드러내는 것은 hover와 키보드 포커스뿐이다.

| 상태 | 모양 |
|------|------|
| 기본 | Fisheye 원본 그대로 (우리 CSS는 칠하는 속성을 선언하지 않는다) |
| hover / focus | 2px 그라데이션 밑줄이 **좌→우로 그려지고**, 글자가 `#0747a6`로 짙어진다. Fisheye가 hover에 붙이는 원본 밑줄은 지운다 |

그라데이션은 `linear-gradient(90deg, #3572b0, #0052cc, #0747a6)`다. 셋 다 이
스타일시트가 이미 쓰던 Atlassian 링크 파랑이다. **확장 액센트인 초록(`#78b600`)을
쓰지 않는다** — 쉬는 상태가 Fisheye 링크 색(파랑)이라 hover에서 초록으로 가면
색상이 튄다. 같은 계열로 짙어지는 편이 '같은 링크가 강조된다'로 읽히고, Jira
Cloud가 이슈 키를 표시하는 방식과도 맞다.

hover에서 `text-decoration: none`을 `!important`로 건다. Fisheye는 링크에 hover
밑줄을 붙이는데, 그 선이 우리가 그리는 그라데이션 바로 위에 겹쳐 두 줄처럼 보인다.
`!important`인 것은 호스트 규칙이 보통 id로 한정되어 있어 우리가 쓸 수 있는
선택자로는 이길 수 없기 때문이다.

움직이는 것은 `background-size`(0 → 전체 너비) 하나뿐이라 컴포지터에서 처리되고,
글자가 밀리거나 줄 높이가 바뀌지 않는다. `prefers-reduced-motion`에서는 전환을
끄므로 hover 시 밑줄이 바로 나타난다.

## 설정

```text
fishhook.linkIssueKeys   # 기본값 true
```

**다른 토글과 달리 기본값이 켬이다.** 저장값이 없으면 켠 것으로 읽는다
(`!== false` 비교 — `=== true`로 읽으면 처음 쓰는 사용자에게 꺼진 것으로 보인다).
Application Link가 정상인 Fisheye에서는 앵커를 건드리지 않으므로 기본으로 켜도
잃는 것이 없다.

토글을 끄면 `stop()`이 observer를 끊는다. 이미 바뀐 링크는 **페이지를 새로고침할
때까지 남는다** — 원본 `href`를 따로 보관하지 않는다.

`fishhook.jiraBaseUrl`이 비어 있으면 아무것도 하지 않는다. Jira 경로를 저장하면
`chrome.storage.onChanged`로 이미 열려 있는 Fisheye 탭에서도 바로 시작한다.

## 수동 검증 체크리스트

- [ ] 쉬는 상태의 `GS-XXXXX`가 주변 Fisheye 텍스트/링크와 똑같이 보인다
      (확장이 칠한 흔적이 없다)
- [ ] 마우스를 올리면 그라데이션 밑줄이 **좌에서 우로** 그려지고 글자가 짙은 파랑이 된다
- [ ] hover에서 밑줄이 두 줄로 겹쳐 보이지 않는다 (Fisheye 원본 밑줄이 사라진다)
- [ ] 클릭하면 새 탭에 설정된 Jira 이슈가 열린다
- [ ] `Authenticate to see this issue` 툴팁이 `Jira로 이동 (GS-XXXXX)`으로 바뀐다
- [ ] **목록에서 링크를 눌렀을 때 `Authenticate to see this issue` 팝업이 뜨지 않는다**
- [ ] 링크를 눌러도 리뷰 행 클릭(리뷰 열기)이 같이 일어나지 않는다
- [ ] 대시보드 / `My reviews` 목록의 리뷰 타이틀에 있는 이슈 키도 링크된다
- [ ] 목록을 새로 고치거나 다른 탭으로 전환해 ajax로 다시 그려도 링크가 다시 붙는다
- [ ] 리뷰 키(`RGS-1234`, `CR-9`)에는 링크가 붙지 않는다
- [ ] `UTF-8`, `SHA-256` 같은 약어에는 링크가 붙지 않는다
- [ ] 제목이 `GS-99 … (GS-12 …)`인 리뷰에서 Objectives에 `GS-99` 내용이 뜬다
- [ ] diff 본문과 코드 블록 안의 `GS-123` 형태 문자열에는 링크가 붙지 않는다
- [ ] 코멘트 입력창(textarea)에 `GS-123`을 타이핑해도 입력이 깨지지 않는다
- [ ] 환경설정에서 `이슈 키 링크`를 끄고 새로고침하면 링크가 붙지 않는다
- [ ] Jira 경로를 비워 두면 아무 링크도 생기지 않는다
- [ ] 링크된 키에 `data-fishhook-issue-key`가 붙어 있다 (개발자 도구)
- [ ] 콘솔에 `[fishhook][issue-link]` 경고가 반복해서 찍히지 않는다
