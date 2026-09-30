'use strict';

(function () {
  const STORAGE_KEY = 'fishhook.language';
  const DEFAULT_LANGUAGE = 'en';
  const AUTO_LANGUAGE = 'auto';
  const SUPPORTED_LANGUAGES = new Set(['en', 'ko']);

  const messages = {
    en: {
      'extension.name': 'FishHook',
      'extension.description': 'Show Jira content inside Fisheye.',
      'popup.openOptions': 'Open settings',
      'popup.openJira': 'Jira',
      'popup.openFisheye': 'Fisheye',
      'popup.showDescription': 'Description preview',
      'popup.copyIssue': 'Copy issue as Markdown',
      'popup.copied': 'Copied',
      'popup.copiedToast': 'The issue content was copied to the clipboard as Markdown.',
      'popup.errors.noTab': 'Could not find the active tab. Try again in a moment.',
      'popup.errors.copyUnsupportedPage':
        'Open a Fisheye review page (/cru/) or a Jira issue page, then try again.',
      'popup.errors.copyFailed': 'Could not write to the clipboard. Try again.',
      'popup.errors.unsupportedPage':
        'This works only on Fisheye /cru/ review pages. Open a Fisheye tab and try again.',
      'popup.errors.connectionFailed':
        'Could not attach the extension script to this tab.\n\n· Confirm you are on a Fisheye review page (/cru/)\n· Refresh the page (F5) and try again\n· Check the Fisheye URL in settings\n\n{detail}',
      'popup.errors.issueKeyNotFound':
        'Could not find a Jira issue key (GS-12345 format) on this Fisheye page.',
      'popup.errors.jiraUrlRequired':
        'The Jira URL is not set. Add the Jira URL in settings first.',
      'popup.errors.descriptionNotFound': 'Jira Description is empty or could not be loaded.',
      'popup.errors.loginRequired':
        'You are not logged in to Jira. Log in to Jira first, then try again.',
      'popup.errors.jiraUnreachable':
        'Could not reach Jira. Check the Jira URL in settings and your VPN/network connection.',
      'popup.errors.issueNotFound': 'Jira has no issue {key}, or your account cannot see it.',
      'popup.errors.previewError': 'Could not open the Description preview.',
      'popup.errors.generic':
        'Could not open the Description preview. Try again on a Fisheye review page.',
      'options.title': 'Settings',
      'options.eyebrow': 'fishhook settings',
      'options.description': 'Set the base paths used to show Jira content inside Fisheye.',
      'options.language.label': 'Language',
      'options.language.auto': 'Browser default',
      'options.language.en': 'English',
      'options.language.ko': 'Korean',
      'options.jiraUrl.label': 'Jira URL',
      'options.jiraUrl.placeholder': 'https://jira.<domain>.com',
      'options.jiraUrl.invalid': 'Enter a valid Jira URL.',
      'options.fisheyeUrl.label': 'Fisheye URL',
      'options.fisheyeUrl.placeholder': 'https://fisheye.<domain>.com',
      'options.fisheyeUrl.invalid': 'Enter a valid Fisheye URL.',
      'options.tsJiraUrl.label': 'TS Jira URL',
      'options.tsJiraUrl.placeholder': 'https://tech.<domain>.com/jira',
      'options.tsJiraUrl.hint': 'Where a TS issue key opens. Leave it empty to fall back to the Jira URL.',
      'options.tsJiraUrl.invalid': 'Enter a valid TS Jira URL.',
      'options.save': 'Save',
      'options.saving': 'Saving',
      'options.autoLoadObjectives.label': 'Automatic Jira rendering',
      'options.autoLoadObjectives.enable':
        'Show Jira content in Objectives automatically, without clicking the button',
      'options.descPanelFab.label': 'Description preview button',
      'options.descPanelFab.enable': 'Show Description preview button (📖) at the bottom-right of Fisheye',
      'options.contentFontSize.label': 'Font size',
      'options.contentFontSize.hint':
        'Base font size for Jira content. Headings (h1-h6) scale with it.',
      'options.linkIssueKeys.label': 'Issue key links',
      'options.linkIssueKeys.enable':
        'Link GS-12345 style issue keys on Fisheye pages to Jira',
      'options.popupMenu.label': 'Toolbar popup menu',
      'options.popupMenu.shortcuts': 'Jira · Fisheye shortcut buttons',
      'options.popupMenu.descriptionPreview': 'Description preview button',
      'options.popupMenu.copyIssue': 'Copy issue as Markdown button',
      'options.popupMenu.hint':
        'The shortcuts open the Jira and Fisheye paths saved above in a new tab.',
      'toast.popupShortcutsShown': 'The popup now shows the Jira and Fisheye shortcuts.',
      'toast.popupShortcutsHidden': 'The popup no longer shows the Jira and Fisheye shortcuts.',
      'toast.popupDescriptionPreviewShown': 'The popup now shows the Description preview button.',
      'toast.popupDescriptionPreviewHidden':
        'The popup no longer shows the Description preview button.',
      'toast.popupCopyIssueShown': 'The popup now shows the Markdown copy button.',
      'toast.popupCopyIssueHidden': 'The popup no longer shows the Markdown copy button.',
      'options.reviewInbox.label': 'Review notifications',
      'options.reviewInbox.enable':
        'Show the number of reviews waiting for you on the toolbar icon',
      'options.reviewInbox.hint':
        'Pin fishhook to the toolbar to see the badge. You need to be logged in to Fisheye; "!" means the session expired.',
      'options.reviewInbox.interval': 'Check every',
      'options.reviewInbox.minutes': '{minutes} min',
      'options.experimental.label': 'Experimental features',
      'options.experimental.enable': 'Turn on features that are still in development.',
      'options.experimental.listLabel': 'Currently experimental',
      'options.experimental.items.loginLink':
        'Login link on the Jira login toast, and the automatic retry when you come back',
      'options.experimental.items.contentFontSize':
        'Adjusting the base font size of Jira content',
      'toast.experimentalEnabled': 'Experimental features are on.',
      'toast.experimentalDisabled': 'Experimental features are off.',
      'toast.saved': 'Saved.',
      'toast.languageChanged': 'Language changed.',
      'toast.invalidJiraUrl': 'Check the Jira URL.',
      'toast.invalidFisheyeUrl': 'Check the Fisheye URL.',
      'toast.invalidTsJiraUrl': 'Check the TS Jira URL.',
      'toast.loadFailed': 'Could not load settings.',
      'toast.saveFailed': 'Could not save settings.',
      'toast.autoLoadObjectivesEnabled':
        'Jira content now loads automatically on Fisheye review pages.',
      'toast.autoLoadObjectivesDisabled': 'Jira content no longer loads automatically.',
      'toast.reviewInboxEnabled': 'Waiting reviews now show on the toolbar icon.',
      'toast.reviewInboxDisabled': 'Waiting reviews no longer show on the toolbar icon.',
      'toast.reviewInboxIntervalSaved': 'Checking for reviews every {minutes} min.',
      'toast.linkIssueKeysEnabled': 'Issue keys on Fisheye pages now link to Jira.',
      'toast.linkIssueKeysDisabled': 'Issue keys on Fisheye pages are no longer linked.',
      'toast.contentFontSizeSaved': 'Jira content now renders at {size}px.',
      'toast.descPanelFabEnabled': 'The Description preview button is now shown.',
      'toast.descPanelFabDisabled': 'The Description preview button is now hidden.',
      'toast.close': 'Close',
      'objectives.loadAriaLabel': 'Load Jira content',
      'objectives.loadTitle': 'Show Jira content in Objectives',
      'objectives.fallbackText': 'Load content',
      'objectives.loading': 'Loading Jira content.',
      'objectives.restore': 'View original',
      'objectives.openJira': 'Go to Jira',
      'objectives.fixVersions': 'Fix versions',
      'objectives.affectsVersions': 'Affects versions',
      'objectives.tsIssue': 'TS issue',
      'objectives.jiraUrlRequired': 'The Jira URL is not set. Add the Jira URL in settings first.',
      'objectives.loginRequired': 'You are not logged in to Jira. Log in to Jira first, then try again.',
      'objectives.loginRequiredReturn':
        'You are not logged in to Jira. Log in, then come back to this tab — it reloads by itself.',
      'objectives.loginRequiredAction': 'Open Jira login',
      'objectives.jiraUnreachable':
        'Could not reach Jira ({host}). Check the Jira URL in settings and your VPN/network connection.',
      'objectives.issueNotFound': 'Jira has no issue {key}, or your account cannot see it.',
      'objectives.toastCloseAria': 'Dismiss notification',
      'objectives.issueKeyNotFound': 'Could not find a Jira issue key on this Fisheye page.',
      'objectives.targetNotFound': 'Could not find the Objectives area.',
      'objectives.loadFailed': 'Could not load Jira content.',
      'copy.issueType': 'Type',
      'copy.status': 'Status',
      'copy.fixVersions': 'Fix versions',
      'copy.affectsVersions': 'Affects versions',
      'copy.tsIssue': 'TS issue',
      'copy.noDescription': '(no description)',
    },
    ko: {
      'extension.name': 'FishHook',
      'extension.description': 'Fisheye에서 Jira 내용을 보여줍니다.',
      'popup.openOptions': '환경설정 열기',
      'popup.openJira': 'Jira',
      'popup.openFisheye': 'Fisheye',
      'popup.showDescription': 'Description 미리보기',
      'popup.copyIssue': '이슈 내용 Markdown 복사',
      'popup.copied': '복사됨',
      'popup.copiedToast': '이슈 내용이 Markdown 형태로 클립보드에 복사되었습니다.',
      'popup.errors.noTab': '활성 탭을 찾지 못했습니다. 잠시 후 다시 시도해 주세요.',
      'popup.errors.copyUnsupportedPage':
        'Fisheye 리뷰 페이지(/cru/) 또는 Jira 이슈 페이지에서 다시 시도해 주세요.',
      'popup.errors.copyFailed': '클립보드에 쓰지 못했습니다. 다시 시도해 주세요.',
      'popup.errors.unsupportedPage':
        'Fisheye /cru/ 리뷰 페이지에서만 사용할 수 있습니다. Fisheye 탭을 연 뒤 다시 시도해 주세요.',
      'popup.errors.connectionFailed':
        '이 탭에 확장 스크립트를 붙이지 못했습니다.\n\n· Fisheye 리뷰 페이지(/cru/)인지 확인\n· 페이지 새로고침(F5) 후 다시 시도\n· 환경설정에서 Fisheye 경로가 올바른지 확인\n\n{detail}',
      'popup.errors.issueKeyNotFound':
        'Fisheye 화면에서 Jira 이슈 키(GS-12345 형식)를 찾지 못했습니다.',
      'popup.errors.jiraUrlRequired':
        'Jira 경로가 설정되어 있지 않습니다. 환경설정에서 Jira 경로를 먼저 입력해 주세요.',
      'popup.errors.descriptionNotFound': 'Jira Description이 비어 있거나 가져오지 못했습니다.',
      'popup.errors.loginRequired':
        'Jira에 로그인되어 있지 않습니다. Jira에 먼저 로그인한 뒤 다시 시도해 주세요.',
      'popup.errors.jiraUnreachable':
        'Jira에 연결하지 못했습니다. 환경설정의 Jira 경로와 VPN·네트워크 연결을 확인해 주세요.',
      'popup.errors.issueNotFound': '{key} 이슈를 Jira에서 찾을 수 없거나 볼 권한이 없습니다.',
      'popup.errors.previewError': 'Description 미리보기를 열지 못했습니다.',
      'popup.errors.generic':
        'Description 미리보기를 열지 못했습니다. Fisheye 리뷰 페이지에서 다시 시도해 주세요.',
      'options.title': '환경설정',
      'options.eyebrow': 'fishhook settings',
      'options.description': 'Fisheye에서 Jira 내용을 보여주기 위한 기본 경로를 설정합니다.',
      'options.language.label': '언어',
      'options.language.auto': '브라우저 기본값',
      'options.language.en': '영어',
      'options.language.ko': '한국어',
      'options.jiraUrl.label': 'Jira 경로',
      'options.jiraUrl.placeholder': 'https://jira.<domain>.com',
      'options.jiraUrl.invalid': '올바른 Jira URL을 입력해 주세요.',
      'options.fisheyeUrl.label': 'Fisheye 경로',
      'options.fisheyeUrl.placeholder': 'https://fisheye.<domain>.com',
      'options.fisheyeUrl.invalid': '올바른 Fisheye URL을 입력해 주세요.',
      'options.tsJiraUrl.label': 'TS JIRA 경로',
      'options.tsJiraUrl.placeholder': 'https://tech.<domain>.com/jira',
      'options.tsJiraUrl.hint': 'TS 이슈 번호를 클릭했을 때 열 Jira 경로입니다. 비워 두면 Jira 경로로 이동합니다.',
      'options.tsJiraUrl.invalid': '올바른 TS Jira URL을 입력해 주세요.',
      'options.save': '저장',
      'options.saving': '저장 중',
      'options.autoLoadObjectives.label': 'Jira 자동 렌더링',
      'options.autoLoadObjectives.enable':
        '버튼을 누르지 않아도 Objectives에 Jira 내용을 자동으로 표시',
      'options.descPanelFab.label': 'Description 미리보기 버튼',
      'options.descPanelFab.enable': 'Fisheye 우하단에 Description 미리보기 버튼(📖) 표시',
      'options.contentFontSize.label': '글씨 크기',
      'options.contentFontSize.hint':
        'Jira 내용의 기본 글씨 크기입니다. 제목(h1~h6)도 같은 비율로 커집니다.',
      'options.linkIssueKeys.label': '이슈 키 링크',
      'options.linkIssueKeys.enable': 'Fisheye 화면의 GS-12345 형태 이슈 키에 Jira 링크를 겁니다',
      'options.popupMenu.label': '툴바 팝업 메뉴',
      'options.popupMenu.shortcuts': 'Jira · Fisheye 바로가기 버튼',
      'options.popupMenu.descriptionPreview': 'Description 미리보기 버튼',
      'options.popupMenu.copyIssue': '이슈 내용 Markdown 복사 버튼',
      'options.popupMenu.hint': '바로가기 버튼은 위에 저장한 Jira·Fisheye 경로를 새 탭으로 엽니다.',
      'toast.popupShortcutsShown': '팝업에 Jira·Fisheye 바로가기를 표시합니다.',
      'toast.popupShortcutsHidden': '팝업에서 Jira·Fisheye 바로가기를 숨깁니다.',
      'toast.popupDescriptionPreviewShown': '팝업에 Description 미리보기 버튼을 표시합니다.',
      'toast.popupDescriptionPreviewHidden': '팝업에서 Description 미리보기 버튼을 숨깁니다.',
      'toast.popupCopyIssueShown': '팝업에 Markdown 복사 버튼을 표시합니다.',
      'toast.popupCopyIssueHidden': '팝업에서 Markdown 복사 버튼을 숨깁니다.',
      'options.reviewInbox.label': '리뷰 알림',
      'options.reviewInbox.enable': '내가 리뷰할 항목이 있으면 툴바 아이콘에 개수를 표시',
      'options.reviewInbox.hint':
        '툴바에 fishhook을 고정해야 뱃지가 보입니다. Fisheye에 로그인돼 있어야 하며, "!"는 로그인이 끊겼다는 뜻입니다.',
      'options.reviewInbox.interval': '확인 주기',
      'options.reviewInbox.minutes': '{minutes}분',
      'options.experimental.label': '실험적 기능',
      'options.experimental.enable': '아직 개발중인 기능을 사용합니다.',
      'options.experimental.listLabel': '현재 실험 중인 기능',
      'options.experimental.items.loginLink':
        'Jira 로그인 안내 토스트의 로그인 링크와 복귀 시 자동 재시도',
      'options.experimental.items.contentFontSize': 'Jira 내용의 기본 글씨 크기 조절',
      'toast.experimentalEnabled': '실험적 기능을 켰습니다.',
      'toast.experimentalDisabled': '실험적 기능을 껐습니다.',
      'toast.saved': '저장했습니다.',
      'toast.languageChanged': '언어를 변경했습니다.',
      'toast.invalidJiraUrl': 'Jira 경로를 확인해 주세요.',
      'toast.invalidFisheyeUrl': 'Fisheye 경로를 확인해 주세요.',
      'toast.invalidTsJiraUrl': 'TS JIRA 경로를 확인해 주세요.',
      'toast.loadFailed': '설정을 불러오지 못했습니다.',
      'toast.saveFailed': '설정을 저장하지 못했습니다.',
      'toast.autoLoadObjectivesEnabled': 'Fisheye 리뷰 화면에서 Jira 내용을 자동으로 불러옵니다.',
      'toast.autoLoadObjectivesDisabled': 'Jira 내용을 자동으로 불러오지 않습니다.',
      'toast.reviewInboxEnabled': '리뷰할 항목을 툴바 아이콘에 표시합니다.',
      'toast.reviewInboxDisabled': '리뷰할 항목을 툴바 아이콘에 표시하지 않습니다.',
      'toast.reviewInboxIntervalSaved': '{minutes}분마다 리뷰를 확인합니다.',
      'toast.linkIssueKeysEnabled': 'Fisheye 화면의 이슈 키에 Jira 링크를 겁니다.',
      'toast.linkIssueKeysDisabled': 'Fisheye 화면의 이슈 키에 링크를 걸지 않습니다.',
      'toast.contentFontSizeSaved': 'Jira 내용을 {size}px로 표시합니다.',
      'toast.descPanelFabEnabled': 'Description 미리보기 버튼을 표시합니다.',
      'toast.descPanelFabDisabled': 'Description 미리보기 버튼을 숨깁니다.',
      'toast.close': '닫기',
      'objectives.loadAriaLabel': 'Jira 내용 불러오기',
      'objectives.loadTitle': 'Jira 내용을 Objectives에 표시',
      'objectives.fallbackText': '내용 불러오기',
      'objectives.loading': 'Jira 내용을 불러오는 중입니다.',
      'objectives.restore': '원본 보기',
      'objectives.openJira': 'Jira로 이동',
      'objectives.fixVersions': 'Fix versions',
      'objectives.affectsVersions': 'Affects versions',
      'objectives.tsIssue': 'TS issue',
      'objectives.jiraUrlRequired':
        'Jira 경로가 설정되어 있지 않습니다. 환경설정에서 Jira 경로를 먼저 입력해 주세요.',
      'objectives.loginRequired':
        'Jira에 로그인되어 있지 않습니다. Jira에 먼저 로그인한 뒤 다시 시도해 주세요.',
      'objectives.loginRequiredReturn':
        'Jira에 로그인되어 있지 않습니다. 로그인한 뒤 이 탭으로 돌아오면 자동으로 다시 불러옵니다.',
      'objectives.loginRequiredAction': 'Jira 로그인 열기',
      'objectives.jiraUnreachable':
        'Jira({host})에 연결하지 못했습니다. 환경설정의 Jira 경로와 VPN·네트워크 연결을 확인해 주세요.',
      'objectives.issueNotFound': '{key} 이슈를 Jira에서 찾을 수 없거나 볼 권한이 없습니다.',
      'objectives.toastCloseAria': '알림 닫기',
      'objectives.issueKeyNotFound': 'Fisheye 화면에서 Jira 이슈 키를 찾지 못했습니다.',
      'objectives.targetNotFound': 'Objectives 영역을 찾지 못했습니다.',
      'objectives.loadFailed': 'Jira 내용을 불러오지 못했습니다.',
      'copy.issueType': '타입',
      'copy.status': '상태',
      'copy.fixVersions': 'Fix versions',
      'copy.affectsVersions': 'Affects versions',
      'copy.tsIssue': 'TS issue',
      'copy.noDescription': '(본문 없음)',
    },
  };

  function normalizeLanguage(language) {
    const code = String(language || '').trim().toLowerCase().split('-')[0];
    return SUPPORTED_LANGUAGES.has(code) ? code : null;
  }

  function resolveBrowserLanguage() {
    const candidates = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language];
    for (const candidate of candidates) {
      const normalized = normalizeLanguage(candidate);
      if (normalized) return normalized;
    }
    return DEFAULT_LANGUAGE;
  }

  function resolveLanguage(raw) {
    if (!raw || raw === AUTO_LANGUAGE) return resolveBrowserLanguage();
    return normalizeLanguage(raw) || DEFAULT_LANGUAGE;
  }

  function translate(language, key) {
    const lang = resolveLanguage(language);
    return messages[lang]?.[key] || messages[DEFAULT_LANGUAGE][key] || `[[${key}]]`;
  }

  async function getStoredLanguage() {
    try {
      const data = await chrome.storage.sync.get(STORAGE_KEY);
      const raw = data[STORAGE_KEY];
      return raw === 'en' || raw === 'ko' || raw === AUTO_LANGUAGE ? raw : AUTO_LANGUAGE;
    } catch (_) {
      return AUTO_LANGUAGE;
    }
  }

  async function setStoredLanguage(language) {
    const next = language === 'en' || language === 'ko' ? language : AUTO_LANGUAGE;
    await chrome.storage.sync.set({ [STORAGE_KEY]: next });
    return next;
  }

  window.FishHookI18n = {
    AUTO_LANGUAGE,
    STORAGE_KEY,
    getStoredLanguage,
    messages,
    resolveLanguage,
    setStoredLanguage,
    t: translate,
  };
})();
