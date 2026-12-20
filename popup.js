/*
 * 百度广告过滤器 - 弹窗脚本
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'baiduAdFilterEnabled';
  var toggleEl = document.getElementById('toggle');
  var statusEl = document.getElementById('status');
  var countEl = document.getElementById('count');
  var pageEl = document.getElementById('page');
  var enabled = true;

  function storageArea() {
    try {
      if (window.chrome && chrome.storage) {
        return chrome.storage.sync || chrome.storage.local || null;
      }
    } catch (e) {}
    return null;
  }

  function render() {
    toggleEl.classList.toggle('on', enabled);
    toggleEl.setAttribute('aria-checked', enabled ? 'true' : 'false');
    statusEl.textContent = enabled ? '过滤已开启' : '过滤已关闭';
    statusEl.className = 'status ' + (enabled ? 'on' : 'off');
  }

  function refreshStats() {
    if (!window.chrome || !chrome.tabs || !chrome.tabs.query) return;
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab || tab.id === undefined || tab.id === null) {
        pageEl.textContent = '没有找到当前标签页';
        countEl.textContent = '—';
        return;
      }
      try {
        chrome.tabs.sendMessage(tab.id, { type: 'BAIDU_AD_FILTER_STATS' }, function (resp) {
          if (chrome.runtime.lastError || !resp) {
            pageEl.textContent = '当前页面不是可识别的百度搜索页';
            countEl.textContent = '—';
            return;
          }
          pageEl.textContent = '已连接当前百度页面';
          countEl.textContent = String(resp.hiddenCount || 0);
        });
      } catch (e) {
        pageEl.textContent = '无法与当前页面通信';
        countEl.textContent = '—';
      }
    });
  }

  function applyEnabled(value) {
    enabled = value !== false;
    render();
  }

  // 读取当前开关状态
  var area = storageArea();
  if (area) {
    try {
      area.get(STORAGE_KEY, function (res) {
        applyEnabled(res && res[STORAGE_KEY] !== false);
      });
    } catch (e) {
      applyEnabled(true);
    }
    try {
      if (chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener(function (changes) {
          if (changes && changes[STORAGE_KEY]) {
            applyEnabled(changes[STORAGE_KEY].newValue !== false);
          }
        });
      }
    } catch (e) {}
  } else {
    applyEnabled(true);
  }

  render();
  refreshStats();

  toggleEl.addEventListener('click', function () {
    enabled = !enabled;
    render();
    var a = storageArea();
    if (a) {
      try {
        a.set({ [STORAGE_KEY]: enabled });
      } catch (e) {}
    }
    // 等页面脚本切换后再刷新数量
    setTimeout(refreshStats, 250);
  });

  // 弹窗打开期间持续刷新数量
  setInterval(refreshStats, 1500);
})();
