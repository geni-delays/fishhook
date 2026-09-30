# fishhook Options Page Design

## 목적

`fishhook`의 환경설정 페이지는 확장 프로그램이 접근할 Jira/Fisheye 경로를 사용자가 직접 지정하는 곳이다.
설정 항목은 최소화하고, 경로는 Jira / Fisheye / TS JIRA 세 개만 관리한다.
이 중 TS JIRA 경로만 선택 입력이다.

## 진입 방식

Chrome Extension toolbar의 `fishhook` 버튼을 누르면 작은 메뉴(툴바 팝업)를 표시한다.

```text
[icon]

[↗ Jira] [↗ Fisheye]          <- 바로가기 (새 탭)
[Description 미리보기]
[이슈 내용 Markdown 복사]
[환경설정 열기]
```

- **바로가기**: 저장된 Jira / Fisheye 경로를 `chrome.tabs.create`로 새 탭에 열고
  팝업을 닫는다. 두 버튼이 한 줄에 반씩 나란히 놓인다.
  - 이름 앞에 외부 링크 아이콘(인라인 SVG, 글자색을 따름)을 붙여 "페이지 이동"임을
    드러낸다. 문구는 아이콘 옆 `<span data-i18n>`에만 건다 — 버튼에 걸면 언어 적용
    (`textContent` 대입)이 아이콘을 지운다.
  - 경로가 설정되지 않은 쪽은 **숨긴다**(비활성으로 두지 않는다). 하나만 남으면 한 줄을
    다 차지하고, 둘 다 없으면 줄 자체가 사라진다.
  - `http(s)` URL만 연다. 다른 빌드에서 동기화된 이상한 값은 버튼을 숨기는 쪽으로 떨어진다.
- **Description 미리보기 / 이슈 내용 Markdown 복사**: 현재 탭에서 동작한다
  ([issue-markdown-copy.md](./issue-markdown-copy.md)).
- **환경설정 열기**: 항상 보인다. 숨길 수 있으면 설정으로 돌아올 길이 없어진다.
  배경 없이 보통 굵기의 초록 글씨만 쓴다(hover 때만 옅은 배경). 페이지에 대한 동작이 아니라
  팝업을 떠나는 길이라서, 위의 버튼들과 무게를 다투지 않게 한다.

환경설정 열기를 뺀 세 항목(바로가기 한 묶음, 미리보기, 복사)은 아래 "툴바 팝업 메뉴"
설정으로 각각 숨길 수 있다. 판정은 `src/popup-menu.js`(`resolve`)가 하고 팝업과 옵션
페이지가 같은 모듈을 쓴다.

HTML은 **바로가기·미리보기·복사를 모두 숨긴 상태**로 시작한다. 설정을 한 번도 안 만진
설치의 모습(경로 없음, 미리보기·복사 꺼짐)이라, storage를 읽기 전에 사라질 항목이
잠깐 번쩍이지 않는다.

미리보기·복사 버튼은 배경이 옅은 보조 버튼이고, hover하면 진한 초록 배경에 **흰 글씨**가
된다. 이 hover 규칙은 공통 `.menu-button:hover` **뒤에** 둔다 — 앞에 두면 공통 규칙이
배경만 진한 초록으로 덮어써서 검은 글씨가 그 위에 남는다.
항목 간격은 `+` 마진이 아니라 flex `gap`으로 준다 — 중간 항목이 숨어도 간격이 겹치지 않는다.

## 환경설정 페이지 범위

환경설정 페이지는 아래 요소를 포함한다.

- Jira 경로 입력 창
- Fisheye 경로 입력 창
- TS JIRA 경로 입력 창 (선택)
- Jira 내용 글씨 크기 입력 (별도 카드, 실험적 기능이 켜졌을 때만 보임)
- 실험적 기능 토글 + 실험 목록 (별도 카드, 기본 꺼짐)
- Description 미리보기 FAB 표시 토글 (별도 카드)
- 툴바 팝업 메뉴 토글 세 개 (별도 카드, 바로가기만 기본 켬, 이슈 키 링크 카드 위)
- 리뷰 알림 토글 + 확인 주기 드롭다운 (별도 카드, 기본 켬)
- 언어 선택 (별도 카드)
- 이벤트 토스트

토글은 저장 버튼과 무관하게 **변경 즉시 저장**되고 토스트로 알린다.

## 설정 항목

### 언어

역할:

- popup과 options page에 표시할 언어를 저장한다.
- 지원 언어는 영어와 한국어만 둔다.

선택값:

```text
브라우저 기본값
English
한국어
```

기본 동작:

- 저장된 언어가 없으면 브라우저 기본값을 따른다.
- 브라우저 언어가 영어 또는 한국어이면 해당 언어를 사용한다.
- 브라우저 언어가 영어/한국어가 아니면 영어를 사용한다.

저장 키 후보:

```text
fishhook.language
```

### Jira 경로

역할:

- Jira 이슈 내용을 가져올 기준 경로를 저장한다.
- 한 번에 하나의 Jira 경로만 저장할 수 있다.

예상 입력:

```text
https://jira.<domain>.com
https://<domain>.atlassian.net
```

저장 시 정규화:

- 앞뒤 공백 제거
- 마지막 `/` 제거
- scheme이 없으면 `https://` 보정

예:

```text
jira.<domain>.com/
-> https://jira.<domain>.com
```

검증:

- 빈 값은 저장하지 않는다.
- `http://` 또는 `https://` URL만 허용한다.
- host가 없는 URL은 거부한다.
- 일반 도메인은 `.`을 포함해야 한다.
- 로컬 개발을 위해 `localhost`는 허용한다.
- 저장 시 path, query, hash는 제거하고 origin만 저장한다.

저장 키 후보:

```text
fishhook.jiraBaseUrl
```

### Fisheye 경로

역할:

- fishhook이 동작할 Fisheye 기준 경로를 저장한다.
- 한 번에 하나의 Fisheye 경로만 저장할 수 있다.

예상 입력:

```text
https://fisheye.<domain>.com
```

저장 시 정규화:

- 앞뒤 공백 제거
- 마지막 `/` 제거
- scheme이 없으면 `https://` 보정

검증:

- 빈 값은 저장하지 않는다.
- `http://` 또는 `https://` URL만 허용한다.
- host가 없는 URL은 거부한다.
- 일반 도메인은 `.`을 포함해야 한다.
- 로컬 개발을 위해 `localhost`는 허용한다.
- 저장 시 path, query, hash는 제거하고 origin만 저장한다.

저장 키 후보:

```text
fishhook.fisheyeBaseUrl
```

### TS JIRA 경로

역할:

- TS 이슈(예: `TS-1234`)가 관리되는 Jira의 기준 경로를 저장한다.
- 메타 줄의 TS 이슈 태그를 클릭했을 때 열 경로를 정한다.
- **선택 항목**이다. 비어 있으면 TS 이슈 링크는 Jira 경로를 그대로 쓴다.

예상 입력:

```text
https://tech.<domain>.com/jira
```

`/browse/{이슈번호}`는 자동으로 붙이므로 사용자는 그 앞까지만 입력한다.

```text
https://tech.<domain>.com/jira
-> https://tech.<domain>.com/jira/browse/TS-1234
```

저장 시 정규화:

- 앞뒤 공백 제거
- 마지막 `/` 제거
- scheme이 없으면 `https://` 보정
- **path는 유지한다.** Jira가 `/jira` 같은 context path 아래 설치된 경우가 있어
  origin만 남기면 링크가 깨진다. query와 hash는 제거한다.

검증:

- 빈 값을 허용한다(빈 문자열로 저장, Jira 경로로 폴백).
- 값이 있으면 `http://` 또는 `https://` URL만 허용한다.
- host가 없는 URL은 거부한다.
- 일반 도메인은 `.`을 포함해야 한다. `localhost`는 허용한다.

저장 키:

```text
fishhook.tsJiraBaseUrl
```

TS 이슈 링크는 background가 만든다(`parseTsIssues(json, jiraBaseUrl, tsBaseUrl)`).
`tsBaseUrl`이 비면 `jiraBaseUrl`로 떨어진다.

### Jira 자동 렌더링

역할:

- Fisheye 리뷰 페이지를 열면 아이콘 버튼을 누르지 않아도 Objectives에 Jira 내용을
  표시할지 정한다.
- 기본값은 **끔**이다.
- Objectives 아이콘 버튼은 항상 제공된다. 자동 렌더링으로 내용이 주입된 동안에만
  버튼이 숨고, `원본 보기`로 되돌리면 재렌더 수단으로 다시 나타난다.

저장 키:

```text
fishhook.autoLoadObjectives
```

변경 즉시 저장하고 토스트로 알린다. 이미 열려 있는 Fisheye 탭은 토글을 켠 시점에
바로 자동 렌더링을 시도한다. 동작 규칙은
[objectives-icon-button-design.md](./objectives-icon-button-design.md)의
`자동 렌더링 (옵션)` 절을 참고한다.

### Description 미리보기 버튼(FAB) 표시

역할:

- Fisheye 우측 하단 플로팅 버튼(📖)을 표시할지 정한다.
- 기본값은 **끔**이다. 꺼도 툴바 팝업으로 미리보기를 열 수 있다 — 단 팝업의 미리보기
  버튼도 기본 끔이라, 새 설치에서는 둘 중 하나를 켜야 미리보기 패널에 들어갈 수 있다.

저장 키:

```text
fishhook.showDescriptionPanelFab
```

### 이슈 키 링크

역할:

- Fisheye 화면의 `GS-12345` 형태 이슈 키에 Jira 링크를 걸지 정한다.
- 기본값은 **켬**이다. 저장값이 없으면 켠 것으로 읽는다(`!== false` 비교).

저장 키:

```text
fishhook.linkIssueKeys
```

동작 규칙은 [issue-key-linking.md](./issue-key-linking.md) 참고.

이 토글은 **이슈 키 호버카드의 전제**이기도 하다. 호버카드는 여기서 만든 앵커에
얹히므로 이 토글을 끄면 카드도 뜨지 않는다. 호버카드에는 자기 설정 항목이 없다
([issue-hovercard.md](./issue-hovercard.md)).

### 툴바 팝업 메뉴

역할:

- 툴바 팝업에 어떤 버튼을 보일지 정한다. 토글 세 개가 한 카드에 있다.

| 토글 | 저장 키 | 기본 |
|------|---------|------|
| Jira · Fisheye 바로가기 버튼 | `fishhook.popupShowShortcuts` | **켬** |
| Description 미리보기 버튼 | `fishhook.popupShowDescriptionPreview` | 끔 |
| 이슈 내용 Markdown 복사 버튼 | `fishhook.popupShowCopyIssue` | 끔 |

- 저장값이 **boolean일 때만** 그 값을 따르고, 없거나 다른 타입이면 위 기본값으로 읽는다
  (`popupMenu.isEnabled(name, raw)`, 기본값은 `DEFAULTS`).
- 바로가기 토글은 Jira·Fisheye 두 버튼을 **한 번에** 여닫는다. 한쪽만 끄는 설정은
  두지 않는다.
- 바로가기를 켜도 경로가 없는 쪽은 팝업에 나오지 않는다.
- 이 설정은 **팝업에만** 영향을 준다. Fisheye 우하단 미리보기 FAB는 위의
  "Description 미리보기 버튼(FAB) 표시"가 따로 정한다.
- 변경 즉시 저장하고 토스트로 알린다. 팝업은 열 때마다 새로 읽으므로 다음에 열 때 반영된다.

### 리뷰 알림

역할:

- 내가 리뷰해야 할 Fisheye 리뷰 개수를 툴바 아이콘 뱃지로 보여줄지 정한다.
- 기본값은 **켬**이다. 저장값이 없으면 켠 것으로 읽는다(`!== false` 비교).
- 확인 주기는 드롭다운에서 **3 / 5 / 10 / 30분** 중 고른다. 기본 5분.
  목록에 없는 저장값(다른 빌드에서 동기화된 값 등)은 5분으로 읽는다.
- 토글이 꺼지면 드롭다운은 비활성화되지만 고른 값은 그대로 남는다.
- 토글·드롭다운 모두 변경 즉시 저장하고 토스트로 알린다.
- 카드 하단 안내: 툴바에 fishhook을 **고정**해야 뱃지가 보이고, Fisheye에
  로그인돼 있어야 하며, `!`는 로그인이 끊겼다는 뜻이다.

저장 키:

```text
fishhook.reviewInbox                  # boolean, 기본 true
fishhook.reviewInboxIntervalMinutes   # 3 | 5 | 10 | 30, 기본 5
```

폴링·뱃지 규칙은 [architecture.md](./architecture.md) "리뷰 알림 뱃지" 절 참고.

### 글씨 크기 (🧪 실험적 기능)

역할:

- Fisheye에 주입한 Jira 내용과 Description 미리보기 패널 본문의 **기본 글씨 크기**를
  정한다.
- **`fishhook.experimentalFeatures`에 묶여 있다.** 플래그가 꺼져 있으면 카드가 보이지
  않고, 저장된 크기도 적용하지 않는다 — 이 기능이 없던 때의 크기로 떨어진다.
- 기본값은 **13px**이다. 패널 본문이 원래 쓰던 크기라, 한 번도 만지지 않은 사용자는
  예전과 똑같이 보인다.
- 범위는 **12px ~ 20px**, 1px 단위다. 12px 아래로는 코드 블록 줄번호 여백이
  읽히지 않고, 20px 위로는 제목 한 줄이 패널 기본 폭(480px)을 넘는다.

저장 키:

```text
fishhook.contentFontSize
```

컨트롤은 **숫자 입력(up/down 스피너)**이다. 슬라이더는 두 자리 숫자를 정확히
맞추기 불편해서 쓰지 않는다.

- **저장은 400ms 멈춘 뒤 한 번만** 한다. 스피너를 누르고 있으면 반복 입력이
  들어와 매번 저장하면 sync storage 쓰기와 토스트가 그만큼 쌓인다.
- 타이핑 도중(`input`)에는 **범위 안의 정수일 때만** 저장한다. `16`을 치는 중의
  `1`을 12로 잘라 저장하면 두 번째 자리를 치기도 전에 토스트가 뜬다.
- 입력을 마칠 때(`change` — blur 또는 Enter) 범위를 벗어난 값을 입력창에 되돌려
  적는다. 타이핑 중에 고쳐 쓰면 사용자와 싸우게 된다.

저장이 끝나면 토스트로 `{size}px`를 알린다. 열려 있는 Fisheye 탭은
`chrome.storage.onChanged`로 즉시 반영한다 — 크기 키와 실험 플래그 **둘 다** 감시한다.

**제목은 같은 비율로 커진다.** h1~h6는 절대 px이 아니라 본문 기준 `em` 배수다.

| 태그 | 배수 | 13px에서 |
|------|------|----------|
| h1 | 1.54em | 20px |
| h2 | 1.38em | 18px |
| h3 | 1.23em | 16px |
| h4 | 1.08em | 14px |
| h5 | 1em | 13px |
| h6 | 0.92em | 12px |

코드 블록(`0.92em`), 줄번호 여백, 제목 위 여백(`1.54em`)도 같은 기준을 따른다.
**heading에 px을 다시 넣으면 본문만 커지고 제목은 그대로 남는다** — 새 규칙을
넣을 때는 em으로 적는다.

크기는 `src/font-size.js`가 `<html>`의 `--fishhook-content-font-size` 변수로 얹고,
CSS는 그 변수만 읽는다. 저장값 검증(`normalize`)도 같은 모듈에 있어서, 다른 빌드에서
동기화된 이상한 값이 와도 12~20px로 잘린다. 플래그를 끄면 `apply`가 아니라
`clear`를 불러 **변수를 지운다** — 기본값 13px을 써넣는 게 아니라 CSS 폴백으로
돌려놓는 것이다.

### 실험적 기능 (🧪)

역할:

- 아직 다듬는 중이라 기본으로 켤 수 없는 기능을 **한 스위치로** 여닫는다.
- 기본값은 **끔**이다. 저장값이 없으면 꺼진 것으로 읽는다(`=== true` 비교).

저장 키:

```text
fishhook.experimentalFeatures
```

토글 문구에는 기본값을 적지 않는다 — 체크 상태가 이미 보여주는 정보다. 카드는
플라스크 아이콘(🧪)과 점선 테두리로 다른 설정과 구분한다 — 확정된 설정이
아니라 옵트인 영역이라는 표시다. 토글 아래에 **현재 실험 중인 기능 목록**을 두고,
각 항목은 한 줄에 `이름 … 버전 · 날짜`로 적는다. 날짜는 실험 목록에 들어간 날이다.

| 기능 | 들어간 버전 · 날짜 |
|------|-------------------|
| Jira 로그인 안내 토스트의 로그인 링크와 복귀 시 자동 재시도 | v0.14.0 · 2026-09-01 |
| Jira 내용의 기본 글씨 크기 조절 | v0.19.0 · 2026-09-22 |

**기능을 실험에서 졸업시키거나 뺄 때 이 목록과 `options.html`의 `<ul>`을 같이
고친다.** 목록이 비면 무엇이 실험 중인지 알 수 없어 토글이 의미를 잃는다.

플래그가 꺼져 있을 때는 그 기능이 없던 때의 동작으로 떨어진다 — 로그인 토스트라면
링크와 자동 재시도 없이 문구만 뜨는 예전 토스트다. 실행 중에 플래그를 끄면
content script가 `chrome.storage.onChanged`로 즉시 반영하고, 이미 떠 있는 토스트는
지운다(방금 끈 재시도가 예약된 채 남는 것을 막는다).

### 패널 크기 (사용자 조작으로 자동 저장)

미리보기 패널을 리사이즈하면 크기가 저장되어 다음에 복원된다. 환경설정 페이지에는
노출하지 않는다.

```text
fishhook.descPanelSize
```

## 권한 처리

현재 `manifest.json`은 아래 host permission을 설치 시점에 요청한다.

```json
{
  "host_permissions": ["http://*/*", "https://*/*"]
}
```

Jira/Fisheye origin을 사용자가 임의로 지정하므로 설치 시점에 대상 호스트를 알 수 없어
넓은 권한을 쓴다. 대신 실제 동작은 저장된 origin으로 제한한다.

- 환경설정 저장은 URL만 저장한다. 별도 권한 요청은 하지 않는다.
- content script는 저장된 Fisheye origin과 현재 origin이 일치할 때만 UI를 삽입한다.
- background의 첨부파일 fetch는 저장된 Jira 호스트의 attachment 경로만 허용한다.
- Jira URL이 없거나 로그인되어 있지 않으면 우측 하단 오류 패널로 안내한다.

## 이벤트 토스트

환경설정 페이지의 주요 피드백은 이벤트 토스트로 보여준다.
URL 검증 오류는 사용자가 바로 고칠 수 있도록 입력창 아래에도 표시한다.

토스트 위치:

```text
우측 하단
```

토스트 종류:

- success
- error
- info

토스트 예시:

```text
저장했습니다.
언어를 변경했습니다.
Jira 경로를 확인해 주세요.
Fisheye 경로를 확인해 주세요.
TS JIRA 경로를 확인해 주세요.
설정을 불러오지 못했습니다.
```

동작:

- 3초 후 자동 닫힘
- 새 토스트가 오면 기존 토스트 교체
- 사용자가 닫기 버튼으로 즉시 닫을 수 있음
- 오류 토스트는 success보다 조금 더 오래 표시할 수 있음

## 레이아웃

페이지는 설정 도구처럼 조용하고 명확하게 구성한다.
마케팅형 랜딩 페이지처럼 만들지 않는다.

구조:

```text
Header
  fishhook

Main
  Fisheye에서 Jira 내용을 보여주기 위한 기본 경로를 설정합니다.

  Jira 경로
    [ input ]
    [ validation message ]

  Fisheye 경로
    [ input ]
    [ validation message ]

  TS JIRA 경로
    [ input ]
    [ hint ]
    [ validation message ]

  [저장]

Description preview card
  Description 미리보기 버튼
    [ checkbox ] Fisheye 우하단에 Description 미리보기 버튼(📖) 표시

Toolbar popup menu card
  툴바 팝업 메뉴
    [ checkbox ] Jira · Fisheye 바로가기 버튼
    [ checkbox ] Description 미리보기 버튼
    [ checkbox ] 이슈 내용 Markdown 복사 버튼
    [ hint ]

Font size card (실험적 기능이 켜졌을 때만)
  🧪 글씨 크기
    [ 13 ] px

Language card
  언어
    [ select ]

Toast
```

## UI 원칙

- 입력창은 한 줄 URL 입력에 집중한다.
- 경로 입력창 세 개는 넓은 화면에서도 나란히 놓지 않고 **한 줄에 하나씩** 쌓는다.
- 카드 안에 카드를 중첩하지 않는다.
- 설정 항목은 과하게 꾸미지 않고 읽기 쉽게 배치한다.
- 버튼은 명확한 primary action 하나만 둔다.
- 저장 전 변경 여부를 감지해 저장 버튼 상태를 조정할 수 있다.
- 모바일 폭에서도 입력창과 버튼이 겹치지 않아야 한다.

## 상태

환경설정 페이지는 다음 상태를 가진다.

```text
loading
ready
dirty
saving
saved
validation-error
storage-error
```

상태별 기대 동작:

- `loading`: 저장된 값을 불러오는 중이다.
- `ready`: 저장된 값이 입력창에 표시된 상태다.
- `dirty`: 사용자가 값을 변경했다.
- `saving`: 저장 버튼을 비활성화하고 저장 중임을 표시한다.
- `saved`: 저장 완료 토스트를 표시한다.
- `validation-error`: 잘못된 URL 입력을 필드 메시지와 토스트로 안내한다.
- `storage-error`: Chrome storage 오류를 토스트로 안내한다.

## i18n

문구는 `data-i18n` / `data-i18n-placeholder` 속성으로 표시하고, 실제 문자열은
`src/i18n/i18n.js`의 인라인 메시지 객체에서 온다. `src/i18n/{ko,en}.yml`은
참조용 사본이라 **yml만 고치면 화면이 바뀌지 않는다** (AGENTS.md 참고).

사용 중인 키:

```text
options.title, options.eyebrow, options.description, options.save
options.jiraUrl.{label,placeholder,invalid}
options.fisheyeUrl.{label,placeholder,invalid}
options.tsJiraUrl.{label,placeholder,hint,invalid}
options.descPanelFab.{label,enable}
options.contentFontSize.{label,hint}
options.language.{label,auto,en,ko}

toast.saved, toast.languageChanged, toast.loadFailed, toast.saveFailed
toast.invalidJiraUrl, toast.invalidFisheyeUrl
toast.descPanelFab{Enabled,Disabled}
options.popupMenu.{label,shortcuts,descriptionPreview,copyIssue,hint}
toast.popupShortcuts{Shown,Hidden}
toast.popupDescriptionPreview{Shown,Hidden}
toast.popupCopyIssue{Shown,Hidden}
popup.openJira, popup.openFisheye
toast.contentFontSizeSaved
toast.reviewInbox{Enabled,Disabled}
toast.reviewInboxIntervalSaved      # {minutes} 치환
```

## 구현 파일

```text
options/options.html   # 폼, 토글 카드, 언어 카드, 토스트 루트
options/options.js     # 로드/검증/저장, 토글 즉시 저장, i18n 적용
options/options.css
popup/popup.html       # 툴바 팝업 (Jira·Fisheye 바로가기 / 미리보기 열기 / 이슈 내용 Markdown 복사 / 환경설정 열기)
popup/popup.js
popup/popup.css
src/font-size.js       # 글씨 크기 기본값·범위·정규화, CSS 변수 적용
src/popup-menu.js      # 팝업 항목 표시 여부·바로가기 URL 결정 (팝업과 공용)
src/review-inbox.js    # 리뷰 알림 저장 키·주기 선택지·정규화 (background와 공용)
src/i18n/i18n.js       # 언어 결정 + 메시지
```

빌드 도구 없는 일반 JavaScript다. URL 정규화·검증과 토스트는 별도 모듈 없이
`options.js` 안에 있다.

## 완료 기준

- Extension toolbar 버튼을 누르면 환경설정 메뉴가 보인다.
- 메뉴에서 환경설정 페이지를 열 수 있다.
- 브라우저 언어가 영어/한국어이면 해당 언어로 기본 표시된다.
- 브라우저 언어가 영어/한국어가 아니면 영어로 표시된다.
- 환경설정에서 영어/한국어/브라우저 기본값을 선택할 수 있다.
- 언어를 변경하면 즉시 저장되고 변경 완료 토스트가 표시된다.
- Jira 경로를 하나만 입력하고 저장할 수 있다.
- Fisheye 경로를 하나만 입력하고 저장할 수 있다.
- TS JIRA 경로는 비워 둘 수 있고, 비우면 TS 이슈 링크가 Jira 경로를 쓴다.
- 잘못된 URL 입력 시 필드 오류와 토스트가 표시된다.
- 저장 성공 시 토스트가 표시된다.
- 새로고침 후 저장된 값이 다시 표시된다.
- 미리보기 FAB 토글이 즉시 저장되고 토스트가 표시된다.
- 실험적 기능을 켜면 글씨 크기 카드가 나타나고, 숫자를 바꾸면 저장 토스트가 뜬다.
- 리뷰 알림 토글과 확인 주기(3/5/10/30분)가 즉시 저장되고 토스트가 표시된다.
- 팝업에서 Jira·Fisheye를 새 탭으로 바로 열 수 있다.
- 팝업의 바로가기·미리보기·Markdown 복사 버튼을 환경설정에서 각각 숨길 수 있다.
- 사용자 노출 문구가 코드에 하드코딩되지 않고 i18n 키로 표시된다.

## 수동 검증 체크리스트

- [ ] 툴바 아이콘 → 팝업 → 환경설정 페이지 열림
- [ ] Jira/Fisheye/TS JIRA 경로 저장 후 새로고침 → 값 유지
- [ ] `jira.example.com/` 입력 → `https://jira.example.com`으로 정규화 저장
- [ ] 잘못된 URL(`ftp://`, host 없음, `.` 없는 도메인) → 필드 오류 + 토스트, 저장 안 됨
- [ ] `localhost` 입력 → 허용
- [ ] TS JIRA 경로에 `https://tech.example.com/jira/` 입력 → `/jira`가 유지된 채 저장
- [ ] TS JIRA 경로를 채운 뒤 TS 이슈 태그 클릭 → `.../jira/browse/TS-1234` 열림
- [ ] TS JIRA 경로를 비우고 저장 → TS 이슈 태그가 Jira 경로의 `/browse/...`로 열림
- [ ] TS JIRA 경로에 잘못된 URL 입력 → 필드 오류 + 토스트, 저장 안 됨
- [ ] 언어를 한국어/영어로 변경 → 페이지 문구 즉시 변경 + 토스트
- [ ] 환경설정에 Objectives 버튼 표시 토글이 없다 (버튼은 항상 제공)
- [ ] Jira 자동 렌더링 토글 기본값 꺼짐 + 토글 시 토스트 표시
- [ ] 자동 렌더링 토글 켬 → 열려 있는 Fisheye 리뷰 탭에서 바로 Jira 내용 주입
- [ ] 미리보기 FAB 토글 켬 → Fisheye 우하단에 📖 버튼 표시
- [ ] FAB 꺼진 상태에서도 팝업 미리보기 버튼을 켜 두면 툴바 팝업으로 미리보기 열림
- [ ] 실험적 기능이 꺼져 있으면 글씨 크기 카드가 보이지 않는다
- [ ] 실험적 기능을 켜면 카드가 바로 나타나고, 끄면 바로 사라진다
- [ ] 글씨 크기 기본값 13px (저장값 없음) → 예전과 같은 크기로 보인다
- [ ] up/down 스피너를 눌러 크기를 바꾸면 저장 토스트가 뜬다 (누르고 있어도 한 번만)
- [ ] 입력창에 `99`를 치고 Enter → `20`으로 되돌아온다. `5` → `12`
- [ ] `16`을 한 자씩 칠 때 `1`에서 토스트가 뜨지 않는다
- [ ] 열려 있는 Fisheye 탭의 Objectives 내용과 미리보기 패널이 새로고침 없이 커진다
- [ ] 크기를 키워도 h1 > h2 > ... > h6 순서가 유지되고 본문보다 크다
- [ ] 코드 블록 글씨와 줄번호 여백도 같이 커진다
- [ ] 크기를 키운 뒤 실험적 기능을 끄면 열려 있는 탭이 즉시 원래 크기로 돌아온다
- [ ] 다시 켜면 껐을 때의 크기가 그대로 살아난다 (값은 지워지지 않는다)
- [ ] 새로고침 후 입력값과 실제 글씨 크기가 유지된다
- [ ] 실험적 기능 토글 기본값 꺼짐 (설치 직후 / 저장값 없음)
- [ ] 토글 시 토스트 표시 + 새로고침해도 값 유지
- [ ] 토글 아래에 실험 목록이 보이고, 각 줄 오른쪽에 `v0.14.0 · 2026-09-01`이 있다
- [ ] 꺼진 상태에서 Jira 미로그인 → 링크 없는 예전 토스트(자동으로 사라짐)
- [ ] 켠 상태에서 Jira 미로그인 → 로그인 링크가 있는 액션 토스트
- [ ] 토스트가 떠 있는 상태에서 토글을 끄면 토스트가 사라진다
- [ ] 팝업 메뉴 카드에서 복사 버튼을 켜면 팝업에 `이슈 내용 Markdown 복사` 항목이 보인다 (동작은
      [issue-markdown-copy.md](./issue-markdown-copy.md) 체크리스트)
- [ ] 리뷰 알림 카드: 토글 기본 켬, 확인 주기 기본 `5분` (저장값 없음)
- [ ] 확인 주기 드롭다운에 `3분 / 5분 / 10분 / 30분` 네 개만 있다 (영어: `3 min` …)
- [ ] 주기를 바꾸면 `{n}분마다 리뷰를 확인합니다.` 토스트, 새로고침해도 값 유지
- [ ] 리뷰 알림 토글을 끄면 드롭다운이 흐려지고(비활성), 툴바 뱃지가 바로 사라진다
- [ ] 다시 켜면 드롭다운에 껐을 때의 주기가 그대로 있다
- [ ] 팝업 맨 위에 `Jira` `Fisheye` 버튼이 반씩 나란히, 이름 앞 링크 아이콘과 함께 보인다 (두 경로 모두 저장된 상태)
- [ ] `Jira` 클릭 → 새 탭에 저장한 Jira 경로가 열리고 팝업이 닫힌다. `Fisheye`도 같다
- [ ] 경로를 하나도 저장하지 않은 설치 → 바로가기 줄이 없고, 위쪽 여백도 어색하지 않다
- [ ] 툴바 팝업 메뉴 카드가 미리보기 버튼 카드와 이슈 키 링크 카드 사이에 있다
- [ ] 영어로 바꿔도 바로가기 버튼의 링크 아이콘이 사라지지 않는다
- [ ] 툴바 팝업 메뉴 카드: 바로가기만 켜져 있고 미리보기·복사는 꺼져 있다 (저장값 없음)
- [ ] 새 설치의 팝업에는 바로가기(경로 저장 시)와 `환경설정 열기`만 보인다
- [ ] 바로가기 토글 끔 → 토스트, 팝업을 다시 열면 바로가기 줄이 없다
- [ ] 미리보기 토글 켬 → 팝업에 `Description 미리보기`가 나타나고 버튼 간격이 고르다. 끄면 사라진다
- [ ] 복사 토글 켬 → 팝업에 `이슈 내용 Markdown 복사`가 나타난다. 끄면 사라진다
- [ ] 미리보기·복사 버튼에 마우스를 올리면 진한 초록 배경에 흰 글씨가 된다
- [ ] 세 토글을 모두 끄면 팝업에 로고와 `환경설정 열기`만 남는다
- [ ] 팝업 토글을 꺼도 Fisheye 우하단 📖 FAB는 FAB 토글대로 유지된다
- [ ] 토글 변경 후 새로고침 → 값 유지. 언어를 영어로 바꾸면 카드 문구와 토스트도 영어
- [ ] 팝업의 `환경설정 열기`는 배경 없이 굵지 않은 초록 글씨만 보이고, 마우스를 올리면 옅은 배경이 깔린다
