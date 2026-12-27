// ==UserScript==
// @name         Gemini High Thinking Lock（思考强度固定 High）
// @namespace    https://github.com/CL-matt/gemini-high-thinking-loc
// @version      1.3.0
// @author       CL-matt
// @license      LicenseRef-MITNC-1.0
// @homepageURL  https://github.com/CL-matt/gemini-high-thinking-loc
// @supportURL   https://github.com/CL-matt/gemini-high-thinking-loc/issues
// @downloadURL  https://raw.githubusercontent.com/CL-matt/gemini-high-thinking-loc/main/userscript/gemini-high-thinking-lock.user.js
// @updateURL    https://raw.githubusercontent.com/CL-matt/gemini-high-thinking-loc/main/userscript/gemini-high-thinking-lock.user.js
// @description  自动将 Gemini 网页版（gemini.google.com）的思考强度固定为 High（高），修复 Firefox 沙箱兼容问题，支持新对话与模型切换后自动保持。
// @match        https://gemini.google.com/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// ==/UserScript==

(() => {
  'use strict';

  const STORAGE_KEY = 'gemini_high_thinking_lock_settings_v1';
  const STEALTH_STYLE_ID = 'gemini-high-thinking-lock-stealth';
  const MAX_RETRIES_PER_SIGNATURE = 6;

  const DEFAULT_SETTINGS = {
    enabled: true,
    targetLevel: 'high',       // 'high' | 'medium' | 'low' | 'extra'
    lockMode: 'always',        // 'always' | 'new-chat'
    autoFallbackModel: 'Neon', // 当检测到 Auto（自动选模型）时，自动切到的模型（如 Neon / Helium）
    modelKeyword: '',          // 可选：填了则会强制锁定该模型；留空则仅在 Auto 时切到 autoFallbackModel
    debug: false
  };

  const PICKER_SELECTORS = [
    'button[data-test-id="bard-mode-menu-button"]',
    '[data-test-id="bard-mode-menu-button"]',
    'bard-mode-switcher button[aria-haspopup="true"]',
    'bard-mode-switcher button[aria-haspopup="menu"]',
    'bard-mode-switcher button.input-area-switch',
    'bard-mode-switcher button'
  ].join(', ');

  const MENU_CONTAINER_SELECTORS = [
    'bard-mode-switcher gem-menu',
    'bard-mode-switcher gem-popover',
    '[data-test-id="gem-mode-menu"]',
    '.cdk-overlay-popover',
    '.cdk-overlay-pane',
    '[role="menu"]',
    '[role="listbox"]',
    '.mat-mdc-menu-panel',
    '[popover]:popover-open'
  ].join(', ');

  const MENU_ITEM_SELECTORS = [
    'bard-mode-switcher gem-menu-item',
    '[data-test-id="gem-mode-menu"] gem-menu-item',
    '.cdk-overlay-popover gem-menu-item',
    'gem-menu-item[role="menuitemradio"]',
    'gem-menu-item[role="menuitem"]',
    'gem-menu-item',
    '.cdk-overlay-container [role="menuitemradio"]',
    '.cdk-overlay-container [role="menuitem"]',
    '.cdk-overlay-container [role="option"]',
    '.cdk-overlay-container button.mat-mdc-menu-item',
    '.cdk-overlay-container .mat-mdc-menu-item',
    '[role="menu"] [role="menuitemradio"]',
    '[role="menu"] [role="menuitem"]',
    '[role="menu"] button',
    '[role="listbox"] [role="option"]',
    '.mat-mdc-menu-panel button.mat-mdc-menu-item',
    '.mat-mdc-menu-panel button'
  ].join(', ');

  const NEW_CHAT_SELECTOR = [
    'a[href="/app"]',
    'a[href*="/app?"]',
    '[data-test-id="new-chat-button"]',
    '[data-test-id="expanded-button"]',
    '[aria-label*="New chat" i]',
    '[aria-label*="新建对话"]',
    '[aria-label*="新对话"]',
    '[aria-label*="新對話"]',
    '[aria-label*="Neuer Chat" i]'
  ].join(', ');

  const SEND_BUTTON_SELECTOR = [
    'button[data-test-id="send-button"]',
    'button.send-button',
    'button[aria-label*="Send" i]',
    'button[aria-label*="发送"]',
    'button[aria-label*="傳送"]',
    'button[aria-label*="提交"]'
  ].join(', ');

  const PICKER_ATTR_REGEX = /(open mode picker|switch model|mode picker|model picker|thinking level|thinking effort|打开模式选择器|開啟模式選擇器|切换模型|切換模型|选择模型|選擇模型|模式选择器|模式選擇器|思考强度|思考強度|思考级别|思考等級)/i;
  const PICKER_MODEL_HINT_REGEX = /(auto|neon|helium|carbon|hydrogen|argon|pro|flash|thinking|fast|ultra|deeper analysis|everyday help|code and complex work|自动|自動|思考|快速|专业|專業)/i;

  const MODEL_ALIASES = [
    ['neon', 'deeper analysis', '深度分析'],
    ['helium', 'everyday help', '日常帮助', '日常幫助'],
    ['carbon', 'code and complex work', '编程与复杂任务', '編程與複雜任務']
  ];
  const PICKER_EXCLUDE_REGEX = /(upgrade|subscribe|account|profile|settings|manage|thoughts|show thinking|升级|升級|订阅|訂閱|账号|帳號|设置|設定|显示思考过程|顯示思考過程)/i;

  const THINKING_TRIGGER_ASCII = /^(thinking\s*level|thinking\s*effort|reasoning\s*effort|effort(\s*level)?|denkaufwand|denkstufe|niveau de r[eé]flexion|nivel de razonamiento)(?=$|[\s(\[·\-:,/])/i;
  const THINKING_TRIGGER_CJK = /^(思考强度|思考強度|思考级别|思考級別|思考等级|思考等級|思考深度|思考程度|推理强度|推理強度|思考レベル)(?=$|[\s(\[（·\-:,，。/]|[^\u4e00-\u9fff])/;

  const LEVEL_CONFIG = {
    auto: {
      valueTokens: ['auto', 'automatic', 'default'],
      labelStart: /^(auto|automatic|automatisch)(?=$|[\s(\[·\-:,/])|^(自动|自動)(?=$|[\s(\[（·\-:,，。/]|[^\u4e00-\u9fff])/i,
      pickerToken: /(?:^|[\s,，·\-:(（/])(auto|automatic|automatisch)(?=$|[\s,，·\-:)）/])|(?<![\u4e00-\u9fff])(自动|自動)(?![\u4e00-\u9fff])/i
    },
    low: {
      valueTokens: ['low', 'minimal'],
      labelStart: /^(low|minimal|niedrig|faible|bajo)(?=$|[\s(\[·\-:,/])|^(低强度|低強度|低档|低檔|低い|低)(?=$|[\s(\[（·\-:,，。/]|[^\u4e00-\u9fff])/i,
      pickerToken: /(?:^|[\s,，·\-:(（/])(low|minimal|niedrig|faible|bajo)(?=$|[\s,，·\-:)）/])|(?<![\u4e00-\u9fff])(低强度|低強度|低档|低檔|低い|低)(?![\u4e00-\u9fff])/i
    },
    medium: {
      valueTokens: ['medium', 'balanced', 'standard'],
      labelStart: /^(medium|balanced|standard|mittel|moyen|medio)(?=$|[\s(\[·\-:,/])|^(中强度|中強度|中等|中档|中檔|标准|標準|中)(?=$|[\s(\[（·\-:,，。/]|[^\u4e00-\u9fff])/i,
      pickerToken: /(?:^|[\s,，·\-:(（/])(medium|balanced|standard|mittel|moyen|medio)(?=$|[\s,，·\-:)）/])|(?<![\u4e00-\u9fff])(中强度|中強度|中等|中档|中檔|标准|標準|中)(?![\u4e00-\u9fff])/i
    },
    high: {
      valueTokens: ['high', 'extended'],
      labelStart: /^(high|extended|hoch|[eé]lev[eé]|alto)(?=$|[\s(\[·\-:,/])|^(高强度|高強度|高档|高檔|高い|高)(?=$|[\s(\[（·\-:,，。/]|[^\u4e00-\u9fff])/i,
      pickerToken: /(?:^|[\s,，·\-:(（/])(high|extended|hoch|[eé]lev[eé]|alto)(?=$|[\s,，·\-:)）/])|(?<![\u4e00-\u9fff])(高强度|高強度|高档|高檔|高い|高)(?![\u4e00-\u9fff])/i
    },
    extra: {
      valueTokens: ['extra', 'xhigh', 'max'],
      labelStart: /^(extra|xhigh|max)(?=$|[\s(\[·\-:,/])|^(极高|極高|超高|最高)(?=$|[\s(\[（·\-:,，。/]|[^\u4e00-\u9fff])/i,
      pickerToken: /(?:^|[\s,，·\-:(（/])(extra|xhigh|max)(?=$|[\s,，·\-:)）/])|(?<![\u4e00-\u9fff])(极高|極高|超高|最高)(?![\u4e00-\u9fff])/i
    }
  };

  function loadSettings() {
    try {
      const saved =
        typeof GM_getValue === 'function'
          ? GM_getValue(STORAGE_KEY, null)
          : JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        return { ...DEFAULT_SETTINGS, ...saved };
      }
    } catch (_) {
      // ignore
    }
    return { ...DEFAULT_SETTINGS };
  }

  function saveSettings(next) {
    settings = { ...settings, ...next };
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(STORAGE_KEY, settings);
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      }
    } catch (_) {
      // ignore
    }
  }

  let settings = loadSettings();
  let isRunning = false;
  let debounceTimer = null;
  let lastVerifiedSignature = '';
  let failedSignature = '';
  let failedCount = 0;
  let lastHref = location.href;
  let manualOverrideForSession = false;
  let lastStatusCode = 'idle';
  let lastStatusMsg = '初始化中';

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function isElementNode(el) {
    return Boolean(el && typeof el === 'object' && el.nodeType === 1);
  }

  function log(...args) {
    if (settings.debug) {
      console.log('[Gemini High Lock]', ...args);
    }
  }

  function warn(...args) {
    console.warn('[Gemini High Lock]', ...args);
  }

  function normalizeText(text) {
    return (text || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function buildModelRegex(keyword) {
    const cleaned = normalizeText(keyword);
    if (!cleaned) return null;
    const lower = cleaned.toLowerCase();
    const aliasGroup = MODEL_ALIASES.find((group) => group.includes(lower));
    if (aliasGroup) {
      return new RegExp(
        aliasGroup.map((term) => escapeRegex(term).replace(/\s+/g, '\\s+')).join('|'),
        'i'
      );
    }
    return new RegExp(escapeRegex(cleaned).replace(/\s+/g, '\\s+'), 'i');
  }

  function isAutoPickerText(primary, fullText) {
    const main = normalizeText(primary || fullText);
    if (!main) return false;
    if (/^(auto|自动|自動)(?=$|[\s(\[（·\-:,，。/]|adapts)/i.test(main)) return true;
    return /\bauto\b/i.test(main) && !/(neon|helium|carbon|deeper analysis|everyday help|pro|flash)/i.test(main);
  }

  function getComputedStyleSafe(el) {
    try {
      const win = (el && el.ownerDocument && el.ownerDocument.defaultView) || window;
      return win.getComputedStyle(el);
    } catch (_) {
      return null;
    }
  }

  function queryAllDeep(selector, root = document) {
    const results = [];
    const seen = new Set();

    function collect(node) {
      if (!node || typeof node.querySelectorAll !== 'function') return;
      let matched;
      try {
        matched = node.querySelectorAll(selector);
      } catch (_) {
        matched = [];
      }
      for (const el of matched) {
        if (!seen.has(el)) {
          seen.add(el);
          results.push(el);
        }
      }
      let all;
      try {
        all = node.querySelectorAll('*');
      } catch (_) {
        all = [];
      }
      for (const el of all) {
        if (el.shadowRoot) {
          collect(el.shadowRoot);
        }
      }
    }

    collect(root);
    return results;
  }

  function isLayoutVisible(el) {
    if (!isElementNode(el)) return false;
    const style = getComputedStyleSafe(el);
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    if (typeof el.getBoundingClientRect !== 'function') return true;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function detectLevelFromText(text, strictStart = false) {
    const cleaned = normalizeText(text);
    if (!cleaned) return '';
    for (const key of ['extra', 'high', 'medium', 'low', 'auto']) {
      const cfg = LEVEL_CONFIG[key];
      const regex = strictStart ? cfg.labelStart : cfg.pickerToken;
      if (regex.test(cleaned)) return key;
    }
    return '';
  }

  function matchesTargetLevel(el, targetLevel) {
    const cfg = LEVEL_CONFIG[targetLevel];
    if (!cfg || !isElementNode(el)) return false;

    const attrText = [
      el.getAttribute('value'),
      el.getAttribute('data-value'),
      el.getAttribute('data-thinking-level'),
      el.getAttribute('data-effort'),
      el.getAttribute('data-test-id')
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    for (const token of cfg.valueTokens) {
      if (
        attrText === token ||
        new RegExp(`(^|[_\\-\\s])${token}($|[_\\-\\s])`, 'i').test(attrText)
      ) {
        return true;
      }
    }

    const label = normalizeText(el.querySelector?.('.label')?.textContent || '');
    const sublabel = normalizeText(el.querySelector?.('.sublabel')?.textContent || '');
    const fallback = normalizeText(el.innerText || el.textContent || '');

    if (label) return cfg.labelStart.test(label);
    if (fallback && cfg.labelStart.test(fallback)) return true;
    return Boolean(sublabel && cfg.labelStart.test(sublabel));
  }

  function isInsideResponseArea(el) {
    if (!isElementNode(el) || typeof el.closest !== 'function') return false;
    return Boolean(
      el.closest('model-response, message-content, response-container, [data-test-id="thoughts-header-button"]')
    );
  }

  function getPickerButton() {
    const direct = queryAllDeep(PICKER_SELECTORS).find(
      (el) => isLayoutVisible(el) && !isInsideResponseArea(el)
    );
    if (direct) return direct;

    const buttons = queryAllDeep('button, [role="button"], [role="combobox"]').filter(
      (btn) =>
        isLayoutVisible(btn) &&
        !isInsideResponseArea(btn) &&
        !btn.closest('[role="menu"], [role="listbox"], .mat-mdc-menu-panel')
    );

    const byAttr = buttons.find((btn) => {
      const testId = btn.getAttribute('data-test-id') || '';
      if (testId === 'thoughts-header-button') return false;
      const meta = [
        btn.getAttribute('aria-label'),
        btn.getAttribute('mattooltip'),
        btn.getAttribute('data-tooltip'),
        btn.getAttribute('title'),
        testId
      ]
        .filter(Boolean)
        .join(' ');
      return PICKER_ATTR_REGEX.test(meta) && !PICKER_EXCLUDE_REGEX.test(meta);
    });
    if (byAttr) return byAttr;

    return (
      buttons.find((btn) => {
        const hasPopup =
          btn.hasAttribute('aria-haspopup') || btn.hasAttribute('aria-expanded');
        const txt = normalizeText(btn.innerText || btn.textContent);
        const hint = `${btn.getAttribute('aria-label') || ''} ${txt}`;
        return (
          hasPopup &&
          txt.length > 0 &&
          txt.length < 48 &&
          PICKER_MODEL_HINT_REGEX.test(txt) &&
          !PICKER_EXCLUDE_REGEX.test(hint)
        );
      }) || null
    );
  }

  function getDedicatedThinkingButton(mainPicker) {
    const candidates = queryAllDeep('button, [role="button"], [role="combobox"]').filter(
      (btn) =>
        btn !== mainPicker &&
        isLayoutVisible(btn) &&
        !isInsideResponseArea(btn) &&
        !btn.closest('[role="menu"], [role="listbox"], .mat-mdc-menu-panel')
    );

    return (
      candidates.find((btn) => {
        const testId = (btn.getAttribute('data-test-id') || '').toLowerCase();
        if (testId === 'thoughts-header-button') return false;
        const meta = normalizeText(
          [
            btn.getAttribute('aria-label'),
            btn.getAttribute('mattooltip'),
            btn.getAttribute('data-tooltip'),
            btn.getAttribute('title'),
            testId
          ]
            .filter(Boolean)
            .join(' ')
        );
        if (PICKER_EXCLUDE_REGEX.test(meta)) return false;
        if (/thinking[-_\s]?(level|effort)|reasoning[-_\s]?effort|思考强度|思考強度|思考级别|思考等級/i.test(meta)) {
          return true;
        }
        const txt = normalizeText(btn.innerText || btn.textContent);
        const hasPopup = btn.hasAttribute('aria-haspopup') || btn.hasAttribute('aria-expanded');
        return Boolean(hasPopup && txt.length > 0 && txt.length < 24 && detectLevelFromText(txt, true));
      }) || null
    );
  }

  function getPickerState(picker) {
    if (!picker) {
      return {
        primary: '',
        secondary: '',
        ariaLabel: '',
        fullText: '',
        detectedLevel: '',
        modelMatches: false,
        levelMatches: false,
        signature: ''
      };
    }

    const dedicated = getDedicatedThinkingButton(picker);
    const primary = normalizeText(picker.querySelector?.('.picker-primary-text')?.textContent);
    const secondary = normalizeText(
      picker.querySelector?.('.picker-secondary-text')?.textContent ||
        (dedicated ? dedicated.innerText || dedicated.textContent : '')
    );
    const ariaLabel = normalizeText(
      [picker.getAttribute('aria-label'), dedicated?.getAttribute('aria-label')].filter(Boolean).join(' ')
    );
    const fullText = normalizeText(picker.innerText || picker.textContent);

    const isAutoModel = isAutoPickerText(primary, fullText);
    const effectiveModelKeyword = settings.modelKeyword || (isAutoModel ? settings.autoFallbackModel : '');
    const modelRegex = buildModelRegex(effectiveModelKeyword);
    const modelMatches =
      !modelRegex ||
      modelRegex.test(primary) ||
      modelRegex.test(ariaLabel) ||
      modelRegex.test(fullText);

    const target = settings.targetLevel || 'high';
    const detectedLevel =
      detectLevelFromText(secondary, true) ||
      detectLevelFromText(secondary, false) ||
      detectLevelFromText(ariaLabel, false) ||
      (primary && fullText.length > primary.length
        ? detectLevelFromText(fullText.replace(primary, ' '), false)
        : !isAutoModel
          ? detectLevelFromText(fullText, false)
          : '');

    const levelMatches = !isAutoModel && detectedLevel === target;

    const signature = [
      location.pathname,
      target,
      normalizeText(settings.autoFallbackModel).toLowerCase(),
      normalizeText(settings.modelKeyword).toLowerCase(),
      primary,
      secondary,
      fullText,
      ariaLabel
    ].join('|');

    return {
      primary,
      secondary,
      ariaLabel,
      fullText,
      isAutoModel,
      effectiveModelKeyword,
      detectedLevel,
      modelMatches,
      levelMatches,
      signature
    };
  }

  function isModelOptionElement(el) {
    if (!isElementNode(el)) return false;
    const testId = el.getAttribute('data-test-id') || '';
    if (testId === 'mode-picker-sign-in-button') return false;
    return el.hasAttribute('data-mode-id') || testId.startsWith('bard-mode-option');
  }

  function isThinkingTriggerElement(el) {
    if (!isElementNode(el) || isModelOptionElement(el)) return false;
    const val = (el.getAttribute('value') || '').toLowerCase();
    const testId = (el.getAttribute('data-test-id') || '').toLowerCase();
    if (val === 'thinking_level' || testId.includes('thinking-level') || testId.includes('thinking_level')) {
      return true;
    }
    const label = normalizeText(el.querySelector?.('.label')?.textContent || el.innerText || el.textContent);
    return THINKING_TRIGGER_ASCII.test(label) || THINKING_TRIGGER_CJK.test(label);
  }

  function isItemSelected(el) {
    if (!isElementNode(el)) return false;
    return (
      el.classList.contains('selected') ||
      el.getAttribute('aria-checked') === 'true' ||
      el.getAttribute('aria-selected') === 'true' ||
      Boolean(el.querySelector?.('.selected, [fonticon="check"], [data-mat-icon-name="check"]'))
    );
  }

  function isItemDisabled(el) {
    if (!isElementNode(el)) return true;
    if (
      el.hasAttribute('disabled') ||
      el.getAttribute('aria-disabled') === 'true' ||
      el.classList.contains('disabled')
    ) {
      return true;
    }
    if (el.querySelector?.('.disabled, [fonticon="lock"], [data-mat-icon-name="lock"]')) {
      return true;
    }
    const innerBtn = el.querySelector?.('button');
    return Boolean(
      innerBtn && (innerBtn.hasAttribute('disabled') || innerBtn.getAttribute('aria-disabled') === 'true')
    );
  }

  function getClickTarget(el) {
    if (!isElementNode(el)) return null;
    if (typeof el.matches === 'function' && el.matches('button, [role="menuitem"], [role="menuitemradio"], [role="option"]')) {
      return el;
    }
    const inner = el.querySelector?.('button, [role="menuitem"], [role="menuitemradio"], [role="option"]');
    return inner && isLayoutVisible(inner) ? inner : el;
  }

  function realClick(el) {
    const target = getClickTarget(el);
    if (!target) return;
    const rect =
      typeof target.getBoundingClientRect === 'function'
        ? target.getBoundingClientRect()
        : { left: 0, top: 0, width: 0, height: 0 };
    // 注意：不能传 view: window，避免 Firefox 油猴沙箱抛出 WebIDL TypeError
    const opts = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      button: 0,
      buttons: 1
    };
    try {
      if (typeof PointerEvent === 'function') {
        target.dispatchEvent(
          new PointerEvent('pointerdown', { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true })
        );
      }
      target.dispatchEvent(new MouseEvent('mousedown', opts));
      if (typeof PointerEvent === 'function') {
        target.dispatchEvent(
          new PointerEvent('pointerup', { ...opts, buttons: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true })
        );
      }
      target.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 }));
    } catch (e) {
      log('Synthetic pre-click events skipped:', e?.message || e);
    }

    if (typeof target.click === 'function') {
      target.click();
    } else {
      target.dispatchEvent(new MouseEvent('click', { ...opts, buttons: 0 }));
    }
  }

  function hoverElement(el) {
    const target = getClickTarget(el);
    if (!target) return;
    const rect =
      typeof target.getBoundingClientRect === 'function'
        ? target.getBoundingClientRect()
        : { left: 0, top: 0, width: 0, height: 0 };
    const opts = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2
    };
    try {
      if (typeof PointerEvent === 'function') {
        target.dispatchEvent(new PointerEvent('pointerenter', { ...opts, bubbles: false }));
        target.dispatchEvent(new PointerEvent('pointerover', opts));
      }
      target.dispatchEvent(new MouseEvent('mouseenter', { ...opts, bubbles: false }));
      target.dispatchEvent(new MouseEvent('mouseover', opts));
    } catch (e) {
      log('Hover event skipped:', e?.message || e);
    }
  }

  function getVisibleMenuItems() {
    const raw = queryAllDeep(MENU_ITEM_SELECTORS).filter((el) => isLayoutVisible(el));
    if (raw.length > 0) return raw;

    const menus = queryAllDeep(MENU_CONTAINER_SELECTORS).filter((el) => isLayoutVisible(el));
    const fallback = [];
    for (const menu of menus) {
      const buttons = queryAllDeep('button, [role="menuitem"], [role="menuitemradio"], [role="option"]', menu).filter(
        (el) => isLayoutVisible(el)
      );
      fallback.push(...buttons);
    }
    return Array.from(new Set(fallback));
  }

  function isAnyLevelOption(el) {
    if (!isElementNode(el) || isModelOptionElement(el) || isThinkingTriggerElement(el)) return false;
    if (el.getAttribute('data-test-id') === 'mode-picker-sign-in-button') return false;
    return ['extra', 'high', 'medium', 'low', 'auto'].some((lvl) => matchesTargetLevel(el, lvl));
  }

  function isPickerMenuOpen(picker) {
    if (picker && picker.getAttribute('aria-expanded') === 'true') return true;
    const dedicated = getDedicatedThinkingButton(picker);
    if (dedicated && dedicated.getAttribute('aria-expanded') === 'true') return true;

    const menus = queryAllDeep(MENU_CONTAINER_SELECTORS).filter((el) => isLayoutVisible(el));
    return menus.some(
      (m) =>
        m.querySelector?.('gem-menu-item, [data-mode-id]') ||
        m.closest?.('bard-mode-switcher') ||
        getVisibleMenuItems().some(
          (item) => isModelOptionElement(item) || isThinkingTriggerElement(item) || isAnyLevelOption(item)
        )
    );
  }

  function getItemSearchText(el) {
    return normalizeText(
      [
        el.querySelector?.('.label')?.textContent || '',
        el.querySelector?.('.sublabel')?.textContent || '',
        el.getAttribute('data-mode-id') || '',
        el.getAttribute('data-test-id') || '',
        el.innerText || el.textContent || ''
      ].join(' ')
    );
  }

  function findModelMenuItem(regex) {
    if (!regex) return null;
    const items = getVisibleMenuItems();
    return (
      items.find((el) => isModelOptionElement(el) && regex.test(getItemSearchText(el))) ||
      items.find(
        (el) =>
          !isThinkingTriggerElement(el) &&
          !isAnyLevelOption(el) &&
          el.getAttribute('data-test-id') !== 'mode-picker-sign-in-button' &&
          regex.test(getItemSearchText(el))
      ) ||
      null
    );
  }

  function findThinkingTrigger() {
    const direct = queryAllDeep('gem-menu-item[value="thinking_level"], [data-test-id*="thinking-level"], [data-test-id*="thinking_level"]').find(
      (el) => isLayoutVisible(el) && !isInsideResponseArea(el)
    );
    if (direct && !isAnyLevelOption(direct)) return direct;
    return getVisibleMenuItems().find((el) => isThinkingTriggerElement(el)) || null;
  }

  function findLevelMenuItem(targetLevel) {
    const items = getVisibleMenuItems();
    return (
      items.find(
        (el) =>
          !isModelOptionElement(el) &&
          !isThinkingTriggerElement(el) &&
          el.getAttribute('data-test-id') !== 'mode-picker-sign-in-button' &&
          matchesTargetLevel(el, targetLevel)
      ) || null
    );
  }

  async function waitFor(fn, timeout = 900, interval = 35) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const value = fn();
      if (value) return value;
      await sleep(interval);
    }
    return fn() || null;
  }

  function setStealthOverlay(active) {
    let style = document.getElementById(STEALTH_STYLE_ID);
    if (active) {
      if (!style) {
        style = document.createElement('style');
        style.id = STEALTH_STYLE_ID;
        style.textContent = `
          bard-mode-switcher gem-menu,
          bard-mode-switcher gem-popover,
          bard-mode-switcher .cdk-overlay-popover,
          .cdk-overlay-container .cdk-overlay-pane,
          .cdk-overlay-container .cdk-overlay-backdrop {
            opacity: 0 !important;
            pointer-events: none !important;
            transition: none !important;
            animation: none !important;
          }
        `;
        (document.head || document.documentElement).appendChild(style);
      }
    } else if (style) {
      style.remove();
    }
  }

  async function ensureMenuOpen(triggerBtn) {
    if (!triggerBtn) return false;
    if (getVisibleMenuItems().length > 0) return true;

    realClick(triggerBtn);
    if (await waitFor(() => getVisibleMenuItems().length > 0, 500)) return true;

    try {
      const target = document.activeElement || document.body;
      target.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'M',
          code: 'KeyM',
          ctrlKey: true,
          shiftKey: true,
          bubbles: true,
          cancelable: true
        })
      );
    } catch (_) {
      // ignore
    }
    return Boolean(await waitFor(() => getVisibleMenuItems().length > 0, 300));
  }

  async function closeMenuIfOpen() {
    const picker = getPickerButton();
    if (!isPickerMenuOpen(picker)) return;

    try {
      const target = document.activeElement || document.body;
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })
      );
    } catch (_) {
      // ignore
    }
    await sleep(60);

    if (picker && picker.getAttribute('aria-expanded') === 'true') {
      picker.click();
      await sleep(60);
    }

    const dedicated = getDedicatedThinkingButton(picker);
    if (dedicated && dedicated.getAttribute('aria-expanded') === 'true') {
      dedicated.click();
      await sleep(60);
    }

    if (isPickerMenuOpen(picker)) {
      const backdrop = document.querySelector('.cdk-overlay-backdrop');
      if (isElementNode(backdrop) && typeof backdrop.click === 'function') {
        backdrop.click();
        await sleep(50);
      }
    }
  }

  function collectDiagnostics() {
    const picker = getPickerButton();
    const dedicated = getDedicatedThinkingButton(picker);
    const items = getVisibleMenuItems();

    const summarize = (el) => {
      if (!isElementNode(el)) return null;
      return {
        tag: el.tagName,
        testId: el.getAttribute('data-test-id'),
        modeId: el.getAttribute('data-mode-id'),
        value: el.getAttribute('value'),
        role: el.getAttribute('role'),
        ariaLabel: el.getAttribute('aria-label'),
        ariaExpanded: el.getAttribute('aria-expanded'),
        ariaHaspopup: el.getAttribute('aria-haspopup'),
        className: (el.getAttribute('class') || '').slice(0, 120),
        text: normalizeText(el.innerText || el.textContent).slice(0, 80)
      };
    };

    const nearButtons = queryAllDeep('button, [role="button"], [role="combobox"]')
      .filter((b) => isLayoutVisible(b) && !isInsideResponseArea(b))
      .slice(0, 25)
      .map(summarize);

    return {
      url: location.origin + location.pathname,
      userAgent: navigator.userAgent,
      settings,
      lastStatusCode,
      lastStatusMsg,
      picker: summarize(picker),
      pickerState: getPickerState(picker),
      dedicatedThinkingBtn: summarize(dedicated),
      visibleMenuItems: items.slice(0, 20).map(summarize),
      visibleButtonsSample: nearButtons
    };
  }

  async function enforceTargetSettings(force = false) {
    if (isRunning) return;
    if (!settings.enabled && !force) return;
    if (!force && settings.lockMode === 'new-chat' && manualOverrideForSession) return;

    const picker = getPickerButton();
    if (!picker) {
      lastStatusCode = 'no-picker';
      lastStatusMsg = '未找到模型/思考强度按钮';
      return;
    }
    if (picker.getAttribute('aria-disabled') === 'true') return;
    if (!force && isPickerMenuOpen(picker)) return;

    const initialState = getPickerState(picker);
    if (initialState.modelMatches && initialState.levelMatches) {
      lastVerifiedSignature = initialState.signature;
      failedSignature = '';
      failedCount = 0;
      lastStatusCode = 'locked';
      lastStatusMsg = `已处于 ${settings.targetLevel.toUpperCase()}`;
      return;
    }

    if (!force && initialState.signature === lastVerifiedSignature) return;
    if (!force && initialState.signature === failedSignature && failedCount >= MAX_RETRIES_PER_SIGNATURE) return;

    const hadEditorFocus = Boolean(
      isElementNode(document.activeElement) &&
        document.activeElement.closest('.ql-editor, rich-textarea, [contenteditable="true"], textarea')
    );

    isRunning = true;
    setStealthOverlay(true);
    let shouldSealSignature = false;
    let shouldRetry = false;

    try {
      const modelRegex = buildModelRegex(initialState.effectiveModelKeyword);
      const targetLevel = settings.targetLevel || 'high';

      if (modelRegex && !initialState.modelMatches) {
        const opened = await ensureMenuOpen(picker);
        if (opened) {
          let modelItem = await waitFor(() => findModelMenuItem(modelRegex), 750);
          if ((!modelItem || isItemDisabled(modelItem)) && initialState.isAutoModel && !settings.modelKeyword) {
            modelItem =
              getVisibleMenuItems().find(
                (el) =>
                  isModelOptionElement(el) &&
                  !isItemDisabled(el) &&
                  !isAutoPickerText(getItemSearchText(el), '')
              ) || null;
          }
          if (modelItem && !isItemDisabled(modelItem) && !isItemSelected(modelItem)) {
            log('Selecting model:', getItemSearchText(modelItem));
            realClick(modelItem);
            await waitFor(() => {
              const s = getPickerState(getPickerButton() || picker);
              return s.modelMatches && !s.isAutoModel;
            }, 800);
            await sleep(160);
          }
        }
      }

      const activePicker = getPickerButton() || picker;
      const dedicatedBtn = getDedicatedThinkingButton(activePicker);
      const stateAfterModel = getPickerState(activePicker);

      if (!stateAfterModel.levelMatches) {
        const menuTriggerBtn = dedicatedBtn || activePicker;
        let opened = await ensureMenuOpen(menuTriggerBtn);
        if (!opened) {
          lastStatusCode = 'menu-failed';
          lastStatusMsg = '未能打开模型/思考强度菜单，将自动重试';
          shouldRetry = true;
        } else {
          await waitFor(() => findLevelMenuItem(targetLevel) || findThinkingTrigger(), 500);
          if (!findLevelMenuItem(targetLevel) && !findThinkingTrigger() && getVisibleMenuItems().length === 0) {
            opened = await ensureMenuOpen(menuTriggerBtn);
            if (opened) {
              await waitFor(() => findLevelMenuItem(targetLevel) || findThinkingTrigger(), 500);
            }
          }
          let levelItem = findLevelMenuItem(targetLevel);
          if (!levelItem) {
            const trigger = findThinkingTrigger();
            if (trigger && !isItemDisabled(trigger)) {
              log('Opening thinking level submenu');
              hoverElement(trigger);
              levelItem = await waitFor(() => findLevelMenuItem(targetLevel), 160);
              if (!levelItem) {
                realClick(trigger);
                levelItem = await waitFor(() => findLevelMenuItem(targetLevel), 600);
              }
            } else {
              lastStatusCode = 'unsupported';
              const isAutoModel =
                !settings.modelKeyword &&
                /\bauto\b|自动|自動/i.test(stateAfterModel.primary || stateAfterModel.fullText);
              lastStatusMsg = isAutoModel
                ? '当前处于 Auto 模式未开放强度，请设置默认模型（如 Pro / Neon）'
                : '当前模型未提供思考强度选项';
              shouldSealSignature = true;
              log(lastStatusMsg);
            }
          }

          if (levelItem) {
            if (isItemDisabled(levelItem)) {
              lastStatusCode = 'disabled';
              lastStatusMsg = `目标强度 ${targetLevel.toUpperCase()} 当前不可选`;
              shouldSealSignature = true;
              log('Target thinking level is disabled:', targetLevel);
            } else if (isItemSelected(levelItem)) {
              lastStatusCode = 'locked';
              lastStatusMsg = `已处于 ${targetLevel.toUpperCase()}`;
              shouldSealSignature = true;
            } else {
              log('Switching thinking level to:', targetLevel);
              realClick(levelItem);
              await waitFor(() => getPickerState(getPickerButton() || activePicker).levelMatches, 750);
              await sleep(120);
              lastStatusCode = 'switched';
              lastStatusMsg = `已自动切换为 ${targetLevel.toUpperCase()}`;
              shouldSealSignature = true;
            }
          }
        }
      } else {
        lastStatusCode = 'locked';
        lastStatusMsg = `已处于 ${targetLevel.toUpperCase()}`;
        shouldSealSignature = true;
      }

      await closeMenuIfOpen();
    } catch (err) {
      warn('执行异常:', err);
      lastStatusCode = 'error';
      lastStatusMsg = err?.message || String(err);
      shouldRetry = true;
    } finally {
      setStealthOverlay(false);
      const finalPicker = getPickerButton();
      const finalSig = finalPicker ? getPickerState(finalPicker).signature : '';

      if (shouldSealSignature && finalSig) {
        lastVerifiedSignature = finalSig;
        failedSignature = '';
        failedCount = 0;
      } else if (shouldRetry && finalSig) {
        if (failedSignature === finalSig) {
          failedCount += 1;
        } else {
          failedSignature = finalSig;
          failedCount = 1;
        }
      }

      if (hadEditorFocus) {
        const editor = document.querySelector(
          '.ql-editor[contenteditable="true"], rich-textarea [contenteditable="true"], textarea'
        );
        if (isElementNode(editor) && typeof editor.focus === 'function') {
          editor.focus({ preventScroll: true });
        }
      }
      isRunning = false;

      if (shouldRetry && failedCount < MAX_RETRIES_PER_SIGNATURE) {
        scheduleCheck(450 * failedCount);
      }
    }
  }

  function scheduleCheck(delay = 160) {
    if (!settings.enabled) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      enforceTargetSettings(false);
    }, delay);
  }

  function handleRouteChange(reason) {
    if (location.href !== lastHref) {
      log('Route changed:', reason, location.href);
      lastHref = location.href;
      manualOverrideForSession = false;
      lastVerifiedSignature = '';
      failedSignature = '';
      failedCount = 0;
      scheduleCheck(250);
    }
  }

  function registerMenuCommands() {
    if (typeof GM_registerMenuCommand !== 'function') return;

    GM_registerMenuCommand('⚡ 立即切换为目标思考强度', () => {
      manualOverrideForSession = false;
      lastVerifiedSignature = '';
      failedSignature = '';
      failedCount = 0;
      enforceTargetSettings(true);
    });

    GM_registerMenuCommand(
      `🔁 启用/暂停自动锁定（当前：${settings.enabled ? '已开启' : '已暂停'}）`,
      () => {
        saveSettings({ enabled: !settings.enabled });
        alert(`Gemini 思考强度锁定已${settings.enabled ? '开启' : '暂停'}（刷新菜单可见更新状态）`);
        if (settings.enabled) {
          lastVerifiedSignature = '';
          failedSignature = '';
          failedCount = 0;
          scheduleCheck(100);
        }
      }
    );

    GM_registerMenuCommand(
      `🎯 切换锁定模式（当前：${settings.lockMode === 'always' ? '始终固定' : '仅新对话'}）`,
      () => {
        const nextMode = settings.lockMode === 'always' ? 'new-chat' : 'always';
        saveSettings({ lockMode: nextMode });
        manualOverrideForSession = false;
        lastVerifiedSignature = '';
        failedSignature = '';
        failedCount = 0;
        alert(`已切换为：${nextMode === 'always' ? '始终固定（推荐）' : '仅新对话自动设置'}`);
        scheduleCheck(100);
      }
    );

    GM_registerMenuCommand(
      `🤖 遇到 Auto 时切换至（当前：${settings.autoFallbackModel || '不切换'}）`,
      () => {
        const input = prompt(
          '当 Gemini 处于 Auto（自动选模型）时，自动切换到哪个模型后再锁定 High？\n默认 Neon（Deeper analysis），也可填 Helium（Everyday help）；留空则停留在 Auto：',
          settings.autoFallbackModel || ''
        );
        if (input === null) return;
        saveSettings({ autoFallbackModel: normalizeText(input) });
        manualOverrideForSession = false;
        lastVerifiedSignature = '';
        failedSignature = '';
        failedCount = 0;
        enforceTargetSettings(true);
      }
    );

    GM_registerMenuCommand(
      `📌 强制固定模型（当前：${settings.modelKeyword || '不强制'}）`,
      () => {
        const input = prompt(
          '留空则允许你自由在 Neon / Helium 间切换（仅自动避开 Auto）；\n如果填入 Neon 或 Helium，则始终强行固定为该模型：',
          settings.modelKeyword || ''
        );
        if (input === null) return;
        saveSettings({ modelKeyword: normalizeText(input) });
        manualOverrideForSession = false;
        lastVerifiedSignature = '';
        failedSignature = '';
        failedCount = 0;
        enforceTargetSettings(true);
      }
    );

    GM_registerMenuCommand(
      `🧠 设置目标强度（当前：${settings.targetLevel.toUpperCase()}）`,
      () => {
        const input = prompt('请输入目标思考强度（high / medium / low / extra）：', settings.targetLevel);
        if (!input) return;
        const normalized = input.trim().toLowerCase();
        if (!['low', 'medium', 'high', 'extra'].includes(normalized)) {
          alert('无效输入，请输入 high、medium、low 或 extra');
          return;
        }
        saveSettings({ targetLevel: normalized });
        manualOverrideForSession = false;
        lastVerifiedSignature = '';
        failedSignature = '';
        failedCount = 0;
        enforceTargetSettings(true);
      }
    );

    GM_registerMenuCommand('📋 复制页面诊断信息（排查未生效原因）', () => {
      const json = JSON.stringify(collectDiagnostics(), null, 2);
      console.log('[Gemini High Lock Diagnostics]\n' + json);
      if (typeof GM_setClipboard === 'function') {
        GM_setClipboard(json);
        alert('已复制页面诊断信息到剪贴板（不含对话内容），直接粘贴发给我即可定位！');
      } else if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(json).then(
          () => alert('已复制页面诊断信息到剪贴板！'),
          () => alert('已输出到控制台（按 F12 查看 [Gemini High Lock Diagnostics]）')
        );
      } else {
        alert('已输出到控制台（按 F12 查看 [Gemini High Lock Diagnostics]）');
      }
    });

    GM_registerMenuCommand(
      `🪵 切换调试日志（当前：${settings.debug ? '开' : '关'}）`,
      () => {
        saveSettings({ debug: !settings.debug });
        alert(`调试日志已${settings.debug ? '开启（请按 F12 查看控制台）' : '关闭'}`);
      }
    );
  }

  document.addEventListener(
    'click',
    (event) => {
      if (!isElementNode(event.target)) return;

      if (event.isTrusted && settings.lockMode === 'new-chat') {
        const menuItem = event.target.closest(MENU_ITEM_SELECTORS);
        if (menuItem && (isAnyLevelOption(menuItem) || isModelOptionElement(menuItem))) {
          manualOverrideForSession = true;
          log('Manual model/level override noted for current chat');
          return;
        }
      }

      if (event.target.closest(NEW_CHAT_SELECTOR)) {
        manualOverrideForSession = false;
        lastVerifiedSignature = '';
        failedSignature = '';
        failedCount = 0;
        scheduleCheck(280);
        return;
      }

      if (event.target.closest(SEND_BUTTON_SELECTOR) && settings.lockMode === 'always') {
        setTimeout(() => {
          if (lastStatusCode === 'unsupported' || lastStatusCode === 'disabled') return;
          const p = getPickerButton();
          if (!p) return;
          const s = getPickerState(p);
          if (s.detectedLevel && !s.levelMatches) {
            lastVerifiedSignature = '';
            scheduleCheck(160);
          }
        }, 450);
      }
    },
    true
  );

  document.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.isComposing &&
        settings.lockMode === 'always' &&
        isElementNode(event.target) &&
        event.target.closest('.ql-editor, rich-textarea, [contenteditable="true"], textarea')
      ) {
        setTimeout(() => {
          if (lastStatusCode === 'unsupported' || lastStatusCode === 'disabled') return;
          const p = getPickerButton();
          if (!p) return;
          const s = getPickerState(p);
          if (s.detectedLevel && !s.levelMatches) {
            lastVerifiedSignature = '';
            scheduleCheck(160);
          }
        }, 450);
      }
    },
    true
  );

  window.addEventListener('popstate', () => handleRouteChange('popstate'));
  window.addEventListener('focus', () => {
    handleRouteChange('focus');
    scheduleCheck(200);
  });

  const observer = new MutationObserver(() => {
    if (location.href !== lastHref) {
      handleRouteChange('mutation');
      return;
    }
    if (isRunning || !settings.enabled) return;
    if (settings.lockMode === 'new-chat' && manualOverrideForSession) return;

    const picker = getPickerButton();
    if (!picker || isPickerMenuOpen(picker)) return;

    const state = getPickerState(picker);
    if (state.signature === lastVerifiedSignature) return;
    if (state.signature === failedSignature && failedCount >= MAX_RETRIES_PER_SIGNATURE) return;

    if (!state.modelMatches || !state.levelMatches) {
      scheduleCheck(160);
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true
  });

  registerMenuCommands();
  scheduleCheck(180);
})();
