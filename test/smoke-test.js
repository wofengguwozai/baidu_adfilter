/*
 * 百度广告过滤器 - 冒烟测试（Node 环境，无第三方依赖）
 *
 * 用一个迷你 DOM 结构模拟百度搜索结果页，加载 content.js，
 * 验证广告识别、包装层保护、开关联动等核心行为。
 *
 * 运行：node test/smoke-test.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');

// ---------------- 迷你 DOM ----------------

class TextNode {
  constructor(text) {
    this.nodeType = 3;
    this._text = String(text);
    this.parentElement = null;
  }
  get textContent() {
    return this._text;
  }
}

function matchSimple(el, rawSel) {
  const sel = rawSel.trim();
  if (!sel) return false;
  if (sel === '*') return true;
  let rest = sel;
  const tagMatch = rest.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
  if (tagMatch) {
    if (el.tagName !== tagMatch[0].toUpperCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  while (rest.length > 0) {
    const cls = rest.match(/^\.([A-Za-z0-9_-]+)/);
    if (cls) {
      const list = el.className.split(/\s+/).filter(Boolean);
      if (list.indexOf(cls[1]) === -1) return false;
      rest = rest.slice(cls[0].length);
      continue;
    }
    const attr = rest.match(/^\[\s*([A-Za-z0-9_-]+)\s*(?:(\*=|=)\s*(?:"([^"]*)"|'([^']*)'|([^\]]*?)))?\s*\]/);
    if (attr) {
      const name = attr[1].toLowerCase();
      if (!el.hasAttribute(name)) return false;
      if (attr[2]) {
        const expected = attr[3] !== undefined ? attr[3] : (attr[4] !== undefined ? attr[4] : (attr[5] || ''));
        const actual = el.getAttribute(name) || '';
        if (attr[2] === '=' && actual !== expected) return false;
        if (attr[2] === '*=' && actual.indexOf(expected) === -1) return false;
      }
      rest = rest.slice(attr[0].length);
      continue;
    }
    return false;
  }
  return true;
}

function matches(el, selector) {
  return selector.split(',').some((group) => matchSimple(el, group));
}

class El {
  constructor(tag, attrs) {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.attrs = {};
    if (attrs) {
      for (const k of Object.keys(attrs)) this.attrs[k.toLowerCase()] = String(attrs[k]);
    }
    this.parentElement = null;
    this.childNodes = [];
  }
  append(...kids) {
    for (const k of kids) {
      const n = typeof k === 'string' ? new TextNode(k) : k;
      n.parentElement = this;
      this.childNodes.push(n);
    }
    return this;
  }
  get children() {
    return this.childNodes.filter((n) => n.nodeType === 1);
  }
  get textContent() {
    return this.childNodes.map((n) => n.textContent).join('');
  }
  get className() {
    return this.attrs.class || '';
  }
  get href() {
    const h = this.attrs.href;
    if (!h) return '';
    try {
      return new URL(h, 'https://www.baidu.com/s').href;
    } catch (e) {
      return h;
    }
  }
  hasAttribute(n) {
    return Object.prototype.hasOwnProperty.call(this.attrs, n.toLowerCase());
  }
  getAttribute(n) {
    const k = n.toLowerCase();
    return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
  }
  setAttribute(n, v) {
    this.attrs[n.toLowerCase()] = String(v);
  }
  removeAttribute(n) {
    delete this.attrs[n.toLowerCase()];
  }
  matches(sel) {
    return matches(this, sel);
  }
  closest(sel) {
    let n = this;
    while (n && n.nodeType === 1) {
      if (matches(n, sel)) return n;
      n = n.parentElement;
    }
    return null;
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (node) => {
      for (const c of node.children) {
        if (matches(c, sel)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }
  contains(other) {
    let n = other;
    while (n) {
      if (n === this) return true;
      n = n.parentElement;
    }
    return false;
  }
}

function E(tag, attrs, ...kids) {
  return new El(tag, attrs || {}).append(...kids);
}

function walkEls(root, out) {
  out = out || [];
  out.push(root);
  for (const c of root.children) walkEls(c, out);
  return out;
}

function byId(root, id) {
  return walkEls(root).find((e) => e.attrs.id === id) || null;
}

// ---------------- 模拟百度结果页 ----------------

function buildPage() {
  const contentLeft = E('div', { id: 'content_left' },
    // 1. 普通自然结果
    E('div', { id: 'r-natural', class: 'result c-container' },
      E('h3', {}, E('a', { href: 'https://example.com/natural' }, '正常结果')),
      E('div', { class: 'c-abstract' }, '这是自然结果的摘要文本')
    ),
    // 2. data-tuiguang 属性广告
    E('div', { id: 'r-attr', class: 'result c-container', 'data-tuiguang': '1689' },
      E('h3', {}, E('a', { href: 'https://example.com/ad1' }, '广告结果一'))
    ),
    // 3. 广告类名
    E('div', { id: 'r-class', class: 'result c-container' },
      E('div', { class: 'source' }, E('span', { class: 'ec_tuiguang_pp_link' }, '广告')),
      E('h3', {}, E('a', { href: 'https://example.com/ad2' }, '广告结果二'))
    ),
    // 4. 纯文本“广告”小标签
    E('div', { id: 'r-label', class: 'result c-container' },
      E('div', { class: 'head' }, E('span', {}, '广告')),
      E('h3', {}, E('a', { href: 'https://example.com/ad3' }, '广告结果三'))
    ),
    // 5. 自然结果：标题恰好是“广告”，不应误伤
    E('div', { id: 'r-title-ad', class: 'result c-container' },
      E('h3', {}, E('a', { href: 'https://example.com/title' }, '广告')),
      E('p', {}, '关于广告行业的介绍文字')
    ),
    // 6. 全部经 baidu.php 跳转 -> 广告
    E('div', { id: 'r-baiduphp', class: 'result c-container' },
      E('h3', {}, E('a', { href: 'https://www.baidu.com/baidu.php?url=abc' }, '跳转广告'))
    ),
    // 7. baidu.php + 外部直链 -> 自然结果
    E('div', { id: 'r-mixed', class: 'result c-container' },
      E('h3', {}, E('a', { href: 'https://www.baidu.com/baidu.php?url=xxx' }, '百度跳转')),
      E('a', { href: 'https://example.com/mixed.html' }, '外部直链')
    ),
    // 8. data-tuiguang="0" 不算广告
    E('div', { id: 'r-zero', class: 'result c-container', 'data-tuiguang': '0' },
      E('h3', {}, E('a', { href: 'https://example.com/zero' }, '非广告'))
    ),
    // 9. 包装层：内含一条广告 + 一条自然结果，只能隐藏广告那条
    E('div', { id: 'wrap', class: 'c-container' },
      E('div', { id: 'wrap-ad', class: 'result' },
        E('span', {}, '广告'),
        E('a', { href: 'https://example.com/wrapad' }, '推广结果')
      ),
      E('div', { id: 'wrap-natural', class: 'result' },
        E('a', { href: 'https://example.com/wrapnatural' }, '正常结果二')
      )
    ),
    // 10. 自然结果：标题链接文字恰好是“推广”（非广告标签）
    E('div', { id: 'r-link-title', class: 'result c-container' },
      E('div', { class: 'title' }, E('a', { href: 'https://example.com/promo' }, '推广')),
      E('div', { class: 'c-abstract' }, '推广相关的正常网页内容')
    )
  );

  return E('html', {},
    E('body', {},
      contentLeft,
      // 11. 移动端式结果（不在 #content_left 内）
      E('div', { id: 'results' },
        E('div', { id: 'm-ad', class: 'result c-container' },
          E('span', {}, '广告'),
          E('a', { href: 'https://example.com/mad' }, '移动广告')
        ),
        E('div', { id: 'm-natural', class: 'result c-container' },
          E('a', { href: 'https://example.com/mnatural' }, '移动自然结果')
        )
      )
    )
  );
}

// ---------------- 静态一致性检查 ----------------

function staticChecks() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.strictEqual(manifest.manifest_version, 3, '主清单应为 Manifest V3');
  assert.strictEqual(manifest.action.default_popup, 'popup.html');
  for (const file of [
    manifest.action.default_popup,
    ...manifest.content_scripts[0].js,
    ...manifest.content_scripts[0].css,
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), '清单引用的文件存在：' + file);
  }
  const iconPaths = new Set();
  if (manifest.icons) Object.values(manifest.icons).forEach((p) => iconPaths.add(p));
  if (manifest.action && manifest.action.default_icon) {
    Object.values(manifest.action.default_icon).forEach((p) => iconPaths.add(p));
  }
  iconPaths.add('icons/icon48.png'); // popup.html 顶部图片
  for (const file of iconPaths) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), '图标文件存在：' + file);
  }
  const popupHtml = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8');
  for (const id of ['toggle', 'status', 'count', 'page']) {
    assert.ok(popupHtml.includes('id="' + id + '"'), 'popup.html 应包含 #' + id);
  }
  const popupJs = fs.readFileSync(path.join(ROOT, 'popup.js'), 'utf8');
  for (const id of ['toggle', 'status', 'count', 'page']) {
    assert.ok(popupJs.includes("getElementById('" + id + "')"), 'popup.js 应引用 #' + id);
  }
  console.log('静态一致性检查通过');
}

// ---------------- 运行内容脚本并断言 ----------------

function main() {
  staticChecks();

  const html = buildPage();
  const documentMock = {
    readyState: 'complete',
    documentElement: html,
    getElementById: (id) => byId(html, id),
    querySelectorAll: (sel) => html.querySelectorAll(sel),
    addEventListener() {},
  };

  let changeListener = null;

  global.window = global;
  global.document = documentMock;
  global.MutationObserver = class {
    constructor() {}
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  };
  global.chrome = {
    storage: {
      sync: {
        get(key, cb) { cb({ baiduAdFilterEnabled: true }); },
        set() {},
      },
      onChanged: {
        addListener(fn) { changeListener = fn; },
      },
    },
    runtime: {
      onMessage: { addListener() {} },
      lastError: undefined,
    },
  };

  require(path.join(ROOT, 'content.js'));

  const isHidden = (id) => byId(html, id).hasAttribute('data-baidu-ad-filter');

  const shouldHide = ['r-attr', 'r-class', 'r-label', 'r-baiduphp', 'wrap-ad', 'm-ad'];
  const shouldShow = ['r-natural', 'r-title-ad', 'r-mixed', 'r-zero', 'wrap', 'wrap-natural', 'r-link-title', 'm-natural'];

  for (const id of shouldHide) {
    assert.strictEqual(isHidden(id), true, id + ' 应被识别为广告并隐藏');
  }
  for (const id of shouldShow) {
    assert.strictEqual(isHidden(id), false, id + ' 不应被隐藏');
  }
  console.log('广告识别与隐藏逻辑通过（隐藏 ' + shouldHide.length + ' 条，保留 ' + shouldShow.length + ' 条）');

  // 关闭开关：恢复所有被隐藏结果
  assert.strictEqual(typeof changeListener, 'function', '应注册 storage.onChanged 监听');
  changeListener({ baiduAdFilterEnabled: { newValue: false } });
  for (const id of shouldHide) {
    assert.strictEqual(isHidden(id), false, id + ' 关闭过滤后应恢复显示');
  }

  // 重新开启：再次隐藏
  changeListener({ baiduAdFilterEnabled: { newValue: true } });
  for (const id of shouldHide) {
    assert.strictEqual(isHidden(id), true, id + ' 重新开启过滤后应再次隐藏');
  }
  for (const id of shouldShow) {
    assert.strictEqual(isHidden(id), false, id + ' 重新开启后仍不应被隐藏');
  }
  console.log('开关联动通过');

  console.log('\n全部测试通过 ✅');
  process.exit(0);
}

main();
