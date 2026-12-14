# fishhook

Fisheye 리뷰 화면에서 연결된 Jira 이슈의 Description을 바로 보여주는 Chrome Extension (Manifest V3).

Fisheye 리뷰 제목에서 Jira 이슈 키를 찾아, Jira REST API로 받아온 내용을 두 곳에 표시한다.

| 표시 위치 | 진입 | 동영상 |
|-----------|------|--------|
| **Objectives 영역** — 리뷰의 Objectives 본문을 Jira 내용으로 임시 교체 | Objectives 라벨 오른쪽 아이콘 버튼 | `<video>` 재생 |
| **Description 미리보기 패널** — 우측 하단 플로팅 패널 | 툴바 팝업 또는 우측 하단 FAB (둘 다 기본 끔, 환경설정에서 켠다) | `[VIDEO]` placeholder |

주입된 내용은 Fisheye 서버에 저장되지 않는다. 새로고침하면 원래 Objectives로 돌아간다.

툴바 팝업의 **이슈 내용 Markdown 복사**는 지금 보고 있는 Fisheye 리뷰 또는 Jira 이슈의
내용을 AI 프롬프트에 바로 붙일 수 있는 Markdown으로 클립보드에 넣는다
([issue-markdown-copy.md](docs/issue-markdown-copy.md)).

툴바 팝업 맨 위에는 설정한 Jira·Fisheye를 새 탭으로 여는 **바로가기** 버튼이 있다.
바로가기·미리보기·Markdown 복사 버튼은 환경설정의 **툴바 팝업 메뉴** 카드에서 각각 켜고 끈다
(바로가기만 기본 켬, 미리보기·복사는 기본 끔).

## 설치 (개발자 모드)

빌드 단계가 없다. 저장소를 클론한 뒤 그대로 로드한다.

1. `chrome://extensions` → **개발자 모드** 켜기
2. **압축해제된 확장 프로그램을 로드** → 이 저장소 폴더 선택

## 설정

툴바 아이콘 → **환경설정**에서 다음을 지정한다.

| 항목 | storage 키 | 설명 |
|------|-----------|------|
| Jira 경로 | `fishhook.jiraBaseUrl` | 이슈를 가져올 Jira origin (`https://jira.example.com`) |
| Fisheye 경로 | `fishhook.fisheyeBaseUrl` | 확장이 동작할 Fisheye origin |
| TS JIRA 경로 | `fishhook.tsJiraBaseUrl` | TS 이슈 링크의 기준 경로 (`https://tech.example.com/jira`). 선택 항목이고, 비우면 Jira 경로를 쓴다 |
| Jira 자동 렌더링 | `fishhook.autoLoadObjectives` | 리뷰 페이지를 열면 버튼 없이 Objectives에 자동 표시 (기본 끔) |
| 미리보기 FAB | `fishhook.showDescriptionPanelFab` | 우측 하단 플로팅 버튼 표시 (기본 끔) |
| 이슈 키 링크 | `fishhook.linkIssueKeys` | Fisheye 화면의 `GS-12345` 이슈 키에 Jira 링크를 건다 (기본 **켬**). 그 키에 마우스를 올리면 상태·제목·담당자 카드가 뜬다 |
| 리뷰 알림 | `fishhook.reviewInbox`, `fishhook.reviewInboxIntervalMinutes` | 내가 리뷰할 Fisheye 리뷰 개수를 툴바 아이콘 뱃지로 표시 (기본 **켬**). 확인 주기 3/5/10/30분 (기본 5분). 툴바에 고정해야 보인다 |
| 툴바 팝업 메뉴 | `fishhook.popupShowShortcuts`, `fishhook.popupShowDescriptionPreview`, `fishhook.popupShowCopyIssue` | 팝업의 Jira·Fisheye 바로가기 / Description 미리보기 / Markdown 복사 버튼을 각각 표시 (바로가기 기본 **켬**, 미리보기·복사 기본 끔). 바로가기는 경로가 설정된 것만 보인다 |
| 🧪 글씨 크기 | `fishhook.contentFontSize` | Jira 내용의 기본 글씨 크기 (12~20px, 기본 13px). 제목은 같은 비율로 커진다. 실험적 기능을 켜야 보인다 |
| 🧪 실험적 기능 | `fishhook.experimentalFeatures` | 다듬는 중인 기능을 켠다 (기본 끔). 현재 목록은 환경설정 카드 안에 표시 |
| 언어 | `fishhook.language` | `auto` / `en` / `ko` |

Jira 내용은 브라우저의 **Jira 로그인 세션**(`credentials: 'include'`)으로 가져온다. Jira에 로그인되어 있지 않으면 오류 패널이 뜬다.
실험적 기능을 켜면 그 안내에 Jira 로그인 링크가 붙고, 로그인 후 Fisheye 탭으로 돌아왔을 때 자동으로 다시 불러온다.

자세한 동작은 [options-page-design.md](docs/options-page-design.md) 참고.

## 구조

```text
manifest.json                    # MV3, content script 12개 + service worker
background.js                    # storage / fetch / 메시지 계약 (Jira REST, attachment 프록시, 리뷰 알림 폴링)
src/                             # Jira 응답 변환 — chrome API 없음, 단위 테스트 대상
  adf-html.js                    # ADF -> HTML 폴백 (병합 셀 표 복원)
  adf-markdown.js                # ADF -> Markdown (클립보드 복사용)
  jira-html.js                   # escape/sanitize/태그 속성/첨부 URL 원시 함수
  jira-media.js                  # 첨부파일 매칭, 썸네일 승격, media card, includeVideo
  jira-adf-restore.js            # ADF 기반 복구 래퍼 + Markdown 본문
  jira-issue-parse.js            # parseIssueDescription + 이슈 필드 파서
  issue-key.js                   # Jira 탭 URL -> 이슈 키
  i18n/i18n.js                   # 런타임 i18n (메시지 인라인)
  i18n/{ko,en}.yml               # 번역 원본 (참조용, 런타임 미사용 — AGENTS.md 참고)
content/
  fisheye-content.js/.css        # 이슈 키 추출, Objectives 버튼/주입, 패널 진입점
  desc-panel.js/.css             # 우측 하단 미리보기 패널
  description-renderer.js        # Jira HTML 후처리 (sanitize, 코드블록, 인라인 코드)
  media-loader.js                # 동영상 hydration (background 경유 blob URL)
  image-lightbox.js              # 클릭 전체화면 오버레이 (이미지/PDF/텍스트 공용)
  attachment-list.js             # 본문 하단 첨부파일 목록과 미리보기
  issue-meta.js                  # 이슈 타입/상태/Fix·Affects versions 줄 (배너·패널 공용)
  issue-link.js                  # Fisheye 화면의 이슈 키에 Jira 링크
  issue-hovercard.js             # 그 링크·Jira URL 링크에 hover -> 상태·제목·담당자 카드
src/review-inbox.js              # 리뷰 알림 설정 정규화·toReview 개수·뱃지 규칙 (background·옵션 공용)
src/popup-menu.js                # 툴바 팝업 항목 표시 여부·바로가기 URL 결정 (팝업·옵션 공용)
src/issue-key.js                 # Jira URL -> 이슈 키 (팝업·content 공용, 제목에 키 없는 리뷰의 본문 폴백)
src/font-size.js                 # 본문 글씨 크기 기본값·범위·CSS 변수 적용 (content·옵션 공용, 🧪)
options/, popup/                 # 환경설정 페이지, 툴바 팝업
test/                            # node --test 기반 테스트
docs/                            # 설계·구현 문서 (docs/README.md 참고)
```

동작 흐름과 메시지 계약은 [docs/architecture.md](docs/architecture.md)에 정리되어 있다.

## 테스트

```bash
node --test
```

의존성 없이 Node 내장 테스트 러너만 사용한다. `src/` 모듈은 그대로 `require`해서 검증하고, `test/helpers/load-background.js`는 service worker 셰임을 만들어 `background.js`를 `importScripts` 배선까지 통째로 로드한다.

## 문서

[docs/README.md](docs/README.md)에 전체 목록이 있다.

## 기여

동작을 바꾸는 작업은 **문서 업데이트 + `manifest.json` 버전 상향 + 테스트 통과**까지
해야 완료다. 규칙은 [AGENTS.md](AGENTS.md)에 있다.

버전은 `manifest.json`의 `version` 필드가 유일한 소스다 (`package.json` 없음).
