(() => {
  'use strict';

  const DEFAULT_SETTINGS = {
    enabled: true,
    targetLevel: 'high',
    lockMode: 'always',
    autoFallbackModel: 'Neon',
    modelKeyword: '',
    debug: false
  };

  const els = {
    enabledToggle: document.getElementById('enabledToggle'),
    statusDot: document.getElementById('statusDot'),
    statusText: document.getElementById('statusText'),
    statusMeta: document.getElementById('statusMeta'),
    levelButtons: Array.from(document.querySelectorAll('.seg-btn')),
    modeRadios: Array.from(document.querySelectorAll('input[name="lockMode"]')),
    autoFallbackModel: document.getElementById('autoFallbackModel'),
    modelKeyword: document.getElementById('modelKeyword'),
    debugToggle: document.getElementById('debugToggle'),
    diagBtn: document.getElementById('diagBtn'),
    applyBtn: document.getElementById('applyBtn')
  };

  let currentSettings = { ...DEFAULT_SETTINGS };
  let keywordTimer = null;
  let fallbackTimer = null;

  function renderSettings(settings) {
    els.enabledToggle.checked = Boolean(settings.enabled);
    els.levelButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.level === settings.targetLevel);
    });
    els.modeRadios.forEach((radio) => {
      radio.checked = radio.value === settings.lockMode;
    });
    if (els.autoFallbackModel.value !== (settings.autoFallbackModel || '')) {
      els.autoFallbackModel.value = settings.autoFallbackModel || '';
    }
    if (els.modelKeyword.value !== (settings.modelKeyword || '')) {
      els.modelKeyword.value = settings.modelKeyword || '';
    }
    els.debugToggle.checked = Boolean(settings.debug);
  }

  function renderStatus(dotClass, text, meta = '') {
    els.statusDot.className = `status-dot ${dotClass || ''}`.trim();
    els.statusText.textContent = text;
    els.statusMeta.textContent = meta;
  }

  function renderContentStatus(status) {
    if (!status) {
      renderStatus('warn', '请在 gemini.google.com 标签页中使用');
      return;
    }

    const parts = [];
    if (status.modelText) parts.push(`模型: ${status.modelText}`);
    if (status.levelText || status.detectedLevel) {
      parts.push(`强度: ${status.levelText || status.detectedLevel.toUpperCase()}`);
    }
    const meta = parts.join(' · ');

    if (!currentSettings.enabled) {
      renderStatus('', '自动锁定已暂停', meta);
      return;
    }

    switch (status.code) {
      case 'locked':
      case 'switched':
        renderStatus('ok', status.message, meta);
        break;
      case 'unsupported':
      case 'disabled':
      case 'no-picker':
        renderStatus('warn', status.message, meta);
        break;
      case 'error':
      case 'menu-failed':
        renderStatus('err', status.message, meta);
        break;
      default:
        renderStatus('', status.message || '已就绪', meta);
        break;
    }
  }

  function saveSettings(patch) {
    currentSettings = { ...currentSettings, ...patch };
    renderSettings(currentSettings);
    chrome.storage.local.set(patch, () => {
      setTimeout(refreshActiveTabStatus, 250);
    });
  }

  function sendToActiveTab(message, callback) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || !tab.id) {
        callback(null);
        return;
      }
      chrome.tabs.sendMessage(tab.id, message, (response) => {
        if (chrome.runtime.lastError || !response || !response.ok) {
          callback(null);
          return;
        }
        callback(response);
      });
    });
  }

  function refreshActiveTabStatus() {
    sendToActiveTab({ type: 'GET_STATUS' }, (resp) => {
      if (!resp) {
        renderStatus('warn', '当前标签页不是 Gemini（或尚未刷新页面）');
        return;
      }
      renderContentStatus(resp.status);
    });
  }

  // Bind UI controls
  els.enabledToggle.addEventListener('change', () => {
    saveSettings({ enabled: els.enabledToggle.checked });
  });

  els.levelButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      saveSettings({ targetLevel: btn.dataset.level || 'high' });
    });
  });

  els.modeRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        saveSettings({ lockMode: radio.value });
      }
    });
  });

  els.autoFallbackModel.addEventListener('input', () => {
    if (fallbackTimer) clearTimeout(fallbackTimer);
    fallbackTimer = setTimeout(() => {
      saveSettings({ autoFallbackModel: els.autoFallbackModel.value.trim() });
    }, 350);
  });

  els.modelKeyword.addEventListener('input', () => {
    if (keywordTimer) clearTimeout(keywordTimer);
    keywordTimer = setTimeout(() => {
      saveSettings({ modelKeyword: els.modelKeyword.value.trim() });
    }, 350);
  });

  els.debugToggle.addEventListener('change', () => {
    saveSettings({ debug: els.debugToggle.checked });
  });

  els.diagBtn.addEventListener('click', () => {
    els.diagBtn.disabled = true;
    sendToActiveTab({ type: 'GET_DIAGNOSTICS' }, (resp) => {
      els.diagBtn.disabled = false;
      if (!resp || !resp.diagnostics) {
        renderStatus('warn', '未连接到 Gemini 页面，请先打开或刷新 gemini.google.com');
        return;
      }
      const text = JSON.stringify(resp.diagnostics, null, 2);
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(
          () => {
            els.diagBtn.textContent = '已复制';
            setTimeout(() => { els.diagBtn.textContent = '复制诊断'; }, 1500);
          },
          () => {
            console.log('[Gemini High Lock Diagnostics]\n' + text);
            renderStatus('warn', '剪贴板不可用，诊断已输出到控制台');
          }
        );
      } else {
        console.log('[Gemini High Lock Diagnostics]\n' + text);
        renderStatus('warn', '诊断已输出到控制台');
      }
    });
  });

  els.applyBtn.addEventListener('click', () => {
    els.applyBtn.disabled = true;
    els.applyBtn.textContent = '切换中...';
    sendToActiveTab({ type: 'APPLY_NOW' }, (resp) => {
      els.applyBtn.disabled = false;
      els.applyBtn.textContent = '立即应用';
      if (!resp) {
        renderStatus('warn', '未连接到 Gemini 页面，请先打开或刷新 gemini.google.com');
        return;
      }
      renderContentStatus(resp.status);
    });
  });

  // Initialize
  chrome.storage.local.get(DEFAULT_SETTINGS, (items) => {
    currentSettings = {
      enabled: Boolean(items.enabled ?? DEFAULT_SETTINGS.enabled),
      targetLevel: items.targetLevel || DEFAULT_SETTINGS.targetLevel,
      lockMode: items.lockMode || DEFAULT_SETTINGS.lockMode,
      autoFallbackModel: items.autoFallbackModel ?? DEFAULT_SETTINGS.autoFallbackModel,
      modelKeyword: items.modelKeyword || '',
      debug: Boolean(items.debug ?? DEFAULT_SETTINGS.debug)
    };
    renderSettings(currentSettings);
    refreshActiveTabStatus();
  });
})();
