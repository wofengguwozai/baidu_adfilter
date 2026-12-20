/*
 * 百度广告过滤器 - 内容脚本
 * 运行于 *.baidu.com，识别并隐藏搜索结果中的推广广告。
 *
 * 识别信号（任一命中即视为广告）：
 *   1. 结果容器或内部元素带有 data-tuiguang / data-ad / data-wise-ad 属性（值非 0/false）；
 *   2. 结果内部出现 ec_tuiguang / ec_wise_ad / ec_ad_ 之类广告专用类名；
 *   3. 结果内部有独立的“广告 / 推广 / 商业推广”小标签（span 等，且不在标题里）；
 *   4. 结果内的外部链接全部经由 baidu.php / e.baidu.com 跳转（自然结果通常直链目标站）。
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'baiduAdFilterEnabled';
  var HIDDEN_ATTR = 'data-baidu-ad-filter';
  var LABEL_TEXTS = ['广告', '推广', '商业推广'];

  var enabled = true;
  var scanTimer = null;
  var domReadyHandled = false;

  // ---------------- 存储 ----------------

  function storageArea() {
    try {
      if (window.chrome && chrome.storage) {
        return chrome.storage.sync || chrome.storage.local || null;
      }
    } catch (e) {}
    return null;
  }

  function readEnabled(callback) {
    var area = storageArea();
    if (!area) {
      callback(true);
      return;
    }
    try {
      area.get(STORAGE_KEY, function (res) {
        var value = res && res[STORAGE_KEY];
        callback(value !== false);
      });
    } catch (e) {
      callback(true);
    }
  }

  // ---------------- 基础判断 ----------------

  function isAdAttrValue(value) {
    if (value === null || value === undefined) return false;
    var s = String(value).trim().toLowerCase();
    return !(s === '0' || s === 'false' || s === 'null' || s === 'no' || s === 'none');
  }

  function hasAdAttr(el) {
    if (!el || !el.getAttribute) return false;
    return isAdAttrValue(el.getAttribute('data-tuiguang')) ||
      isAdAttrValue(el.getAttribute('data-ad')) ||
      isAdAttrValue(el.getAttribute('data-wise-ad'));
  }

  function isSkippable(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.hasAttribute && el.hasAttribute(HIDDEN_ATTR)) return true;
    var tag = el.tagName;
    return tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'NOSCRIPT' ||
      tag === 'BR' || tag === 'HR' || tag === 'TEMPLATE' || tag === 'META' || tag === 'BASE';
  }

  // ---------------- 广告识别 ----------------

  function hasAdSignalElement(root) {
    if (hasAdAttr(root)) return true;

    var attrEls = root.querySelectorAll('[data-tuiguang], [data-ad], [data-wise-ad]');
    for (var i = 0; i < attrEls.length; i++) {
      if (hasAdAttr(attrEls[i])) return true;
    }

    return !!root.querySelector(
      '.ec_tuiguang_pp, .ec_tuiguang_pp_link, [class*="ec_wise_ad"], [class*="ec_ad_"], [class*="tuiguang"]'
    );
  }

  function hasAdLabel(root) {
    var nodes = root.querySelectorAll('span, em, i, b, small, label, div, p');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var text = (el.textContent || '').trim();
      if (text.length > 4 || LABEL_TEXTS.indexOf(text) === -1) continue;
      // 标题里的“广告”二字（比如搜“广告”时）不算标签
      if (el.closest && el.closest('h1, h2, h3, h4, h5, h6')) continue;
      // 含链接的文字（如标题链接恰好叫“推广”）也不当作广告标签
      if (el.querySelector('a')) continue;
      if (el.querySelector('h1, h2, h3, h4, h5, h6, .result, .result-op, .c-container')) continue;
      return true;
    }
    return false;
  }

  function hasAdJumpLinks(root) {
    var links = root.querySelectorAll('a[href]');
    var adJump = 0;
    var otherExternal = 0;
    for (var i = 0; i < links.length; i++) {
      var href = links[i].href || '';
      if (!/^https?:/i.test(href)) continue;
      if (/\/baidu\.php/i.test(href) ||
          /^https?:\/\/(?:[a-z0-9-]+\.)*e\.baidu\.com\//i.test(href) ||
          /baidu\.com\/from=/i.test(href)) {
        adJump++;
        continue;
      }
      try {
        var host = new URL(href).hostname.toLowerCase();
        if (/(^|\.)baidu\.com$/.test(host) ||
            /(^|\.)baidustatic\.com$/.test(host) ||
            /(^|\.)bdstatic\.com$/.test(host) ||
            /(^|\.)bdimg\.com$/.test(host)) {
          continue;
        }
        otherExternal++;
      } catch (e) {}
    }
    return adJump > 0 && otherExternal === 0;
  }

  function isAd(root) {
    return hasAdSignalElement(root) || hasAdLabel(root) || hasAdJumpLinks(root);
  }

  // ---------------- 候选结果收集 ----------------

  // 直接子级中的“结果容器”（移动端聚合卡场景用来避免整块误删）
  function resultChildren(root) {
    var out = [];
    var children = root.children || [];
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child.matches && child.matches('.result, .result-op, .c-container')) out.push(child);
    }
    return out;
  }

  function collectCandidates() {
    var out = [];
    var seen = new Set();

    function add(root) {
      if (!root || seen.has(root) || isSkippable(root)) return;
      var inner = resultChildren(root);
      if (inner.length > 1) {
        // 包装层，拆开只处理里面的每条结果，避免把自然结果一起隐藏
        for (var i = 0; i < inner.length; i++) add(inner[i]);
        return;
      }
      seen.add(root);
      out.push(root);
    }

    var contentLeft = document.getElementById('content_left');
    if (contentLeft) {
      var kids = contentLeft.children || [];
      for (var i = 0; i < kids.length; i++) add(kids[i]);
    }

    var extras = document.querySelectorAll('.result, .result-op, .c-container, [data-tuiguang]');
    for (var j = 0; j < extras.length; j++) {
      var el = extras[j];
      if (seen.has(el)) continue;
      if (contentLeft && contentLeft.contains(el)) continue;
      // 只取最外层结果容器，避免嵌套导致重复判断
      var p = el.parentElement;
      var nested = false;
      while (p) {
        if (p.matches && p.matches('.result, .result-op, .c-container, [data-tuiguang]')) {
          nested = true;
          break;
        }
        p = p.parentElement;
      }
      if (nested) continue;
      add(el);
    }
    return out;
  }

  // ---------------- 扫描与隐藏 ----------------

  function scanNow() {
    if (!enabled) return 0;
    var roots = collectCandidates();
    var hidden = 0;
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      try {
        if (isAd(root)) {
          root.setAttribute(HIDDEN_ATTR, '1');
          hidden++;
        }
      } catch (e) {}
    }
    return hidden;
  }

  function restoreAll() {
    var nodes = document.querySelectorAll('[' + HIDDEN_ATTR + ']');
    for (var i = 0; i < nodes.length; i++) nodes[i].removeAttribute(HIDDEN_ATTR);
  }

  function scheduleScan(delay) {
    if (!enabled) return;
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(function () {
      scanTimer = null;
      scanNow();
    }, delay == null ? 150 : delay);
  }

  // ---------------- 动态加载监听 ----------------

  function startObserver() {
    if (typeof MutationObserver === 'undefined') return;
    var target = document.documentElement || document;
    if (!target) return;
    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        if (mutations[i].type === 'childList' && mutations[i].addedNodes.length > 0) {
          scheduleScan();
          return;
        }
      }
    });
    try {
      observer.observe(target, { childList: true, subtree: true });
    } catch (e) {}
  }

  function onDomReady() {
    if (domReadyHandled) return;
    domReadyHandled = true;
    if (enabled) {
      scanNow();
      scheduleScan(200);
    }
  }

  // ---------------- 启动 ----------------

  function boot() {
    startObserver();

    readEnabled(function (value) {
      enabled = value !== false;
      if (!enabled) {
        restoreAll();
        return;
      }
      scanNow();
      setTimeout(function () { if (enabled) scanNow(); }, 600);
      setTimeout(function () { if (enabled) scanNow(); }, 1600);
      setTimeout(function () { if (enabled) scanNow(); }, 3200);
    });

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onDomReady);
    } else {
      onDomReady();
    }

    // 开关实时联动
    try {
      if (window.chrome && chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener(function (changes) {
          if (!changes || !changes[STORAGE_KEY]) return;
          enabled = changes[STORAGE_KEY].newValue !== false;
          if (enabled) {
            scanNow();
            scheduleScan(300);
          } else {
            restoreAll();
          }
        });
      }
    } catch (e) {}

    // 弹窗查询本页统计
    try {
      if (window.chrome && chrome.runtime && chrome.runtime.onMessage) {
        chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
          if (!msg || msg.type !== 'BAIDU_AD_FILTER_STATS') return;
          sendResponse({
            enabled: enabled,
            hiddenCount: document.querySelectorAll('[' + HIDDEN_ATTR + '="1"]').length,
            running: true
          });
        });
      }
    } catch (e) {}
  }

  boot();
})();
