# 百度广告过滤器（Manifest V3）

> **免责声明**：本项目是个人开源的浏览器扩展，**非百度公司官方产品**，与百度公司没有任何关联、合作或授权关系。名称中的“百度”仅用于说明本扩展的适用对象。本项目仅供学习交流使用，按 [MIT 许可证](LICENSE) 以“按现状”方式提供，不附带任何明示或默示担保；使用本扩展产生的任何风险由使用者自行承担。如权利方认为本项目有不妥之处，欢迎通过 GitHub Issue 联系，我会及时处理。


## 功能

- 自动识别并隐藏百度搜索结果里的广告条目（PC 端 `www.baidu.com/s` 与移动端 `m.baidu.com`）
- 支持翻页、异步加载、动态插入的新结果（MutationObserver 持续监听）
- 工具栏弹窗：一键开启 / 关闭过滤，实时显示本页已隐藏的广告数量
- 过滤逻辑全部在本地执行，不联网、不上传任何数据

## 安装方法

### Chrome / Edge（推荐）

1. 打开扩展管理页：
   - Chrome：地址栏输入 `chrome://extensions/`
   - Edge：地址栏输入 `edge://extensions/`
2. 打开右上角（或左侧）的 **“开发者模式”**
3. 点击 **“加载已解压的扩展程序”**，选择本文件夹 `baidu-ad-filter`（就是包含 `manifest.json` 的这个文件夹）
4. 打开或刷新百度搜索页，例如 `https://www.baidu.com/s?wd=测试`，广告应当被隐藏（安装前已打开的百度页面需要手动刷新一次）
5. 点击工具栏里的扩展图标可以开关过滤、查看已隐藏数量（图标可能被收进“拼图”菜单里，可以把它固定出来）

### 百度浏览器 / 其它 Chromium 浏览器

- 如果浏览器支持 Manifest V3：直接加载本文件夹，步骤同上
- 如果加载时提示清单版本不支持（老版本浏览器只认 Manifest V2）：
  1. 先把现有的 `manifest.json` 改名（比如改成 `manifest.mv3.json`）备份
  2. 把 `manifest.mv2.json` 改名为 `manifest.json`
  3. 再重新加载扩展

> 如果浏览器里根本没有“加载已解压扩展”这类入口，说明它不支持原生扩展，建议改用 Chrome 或 Edge。

## 使用方法

- 安装后默认开启，打开百度搜索结果页即可自动生效
- 点击浏览器工具栏的扩展图标：
  - **过滤开关**：开启 / 关闭过滤（关闭后立即恢复显示被隐藏的结果）
  - **本页已隐藏广告**：查看当前页面被隐藏的广告结果数量

## 识别规则（遇到改版时可以改这里）

核心规则都在 `content.js` 里，改完在扩展管理页点一下“重新加载”即可：

| 位置 | 判断信号 |
| --- | --- |
| `hasAdAttr` | 元素带 `data-tuiguang` / `data-ad` / `data-wise-ad` 属性（值不是 0 / false） |
| `hasAdSignalElement` | 内部出现 `ec_tuiguang`、`ec_wise_ad`、`ec_ad_`、`tuiguang` 等广告类名 |
| `hasAdLabel` | 结果内有独立的“广告 / 推广 / 商业推广”小标签（排除标题里的文字） |
| `hasAdJumpLinks` | 结果内所有外部链接都经由 `baidu.php` / `e.baidu.com` 跳转 |

要新增或放宽规则，直接修改对应函数里的选择器或正则即可；`LABEL_TEXTS` 数组可以增删广告标签文字。

## 文件结构

```
baidu-ad-filter/
├── manifest.json      # Manifest V3 清单
├── manifest.mv2.json  # Manifest V2 备用清单（老浏览器用）
├── content.js         # 核心过滤逻辑（内容脚本）
├── content.css        # 隐藏被标记广告的样式
├── popup.html         # 工具栏弹窗界面
├── popup.js           # 弹窗逻辑
├── icons/             # 图标：icon16 / icon32 / icon48 / icon128 / icon512.png
├── tools/
│   └── make_icons.py  # 可选：重新生成图标（需要 Python + Pillow）
├── test/
│   └── smoke-test.js  # 可选的冒烟测试（node test/smoke-test.js）
├── LICENSE            # MIT 开源许可证
└── README.md          # 本说明
```

## 更换图标

工具栏图标来自 `icons/` 目录，包含 16 / 32 / 48 / 128 像素四种尺寸（另有 512 像素预览图）。默认图标由 `tools/make_icons.py` 用几何图形自绘，不含任何第三方图片或字体素材。想换成自己的图片时：

- **用脚本生成（推荐）**：准备一张正方形（或接近正方形）的图片，安装 Python 和 Pillow 后在本目录运行：

  ```powershell
  python tools/make_icons.py 你的图片.png          # 自定义图片套上同款深蓝圆角底
  python tools/make_icons.py 你的图片.png --plain  # 图片本身当成品图标（居中裁成正方形）
  ```

  然后到扩展管理页点一下“重新加载”，新图标立即生效。

- **手动替换**：直接把准备好的 `icon16.png`、`icon32.png`、`icon48.png`、`icon128.png` 覆盖进 `icons/` 目录即可（建议先备份原文件）。

- **选图小建议**：工具栏里实际只显示 16px 左右，图案越简洁清晰越好；建议使用无版权负担的素材，或直接把图片发给本女仆帮你裁切生成。

## 许可证与声明

- 本项目以 **MIT License** 开源，详见 [LICENSE](LICENSE)。
- 非官方项目，与百度公司无关；“百度”字样仅用于说明适用对象。
- 不收集、不上传任何用户数据，不包含自动点击广告、伪造流量、抓取搜索数据等功能。
- 仅供学习交流使用，使用风险由使用者自行承担。


