# Gemini High Thinking Lock

[![License: MIT + NO CLAUDE](https://img.shields.io/badge/License-MIT%20%2B%20NO%20CLAUDE%20(MITNC--1.0)-blue.svg)](./LICENSE)
[![Browsers](https://img.shields.io/badge/Browsers-Firefox%20%7C%20Chrome%20%7C%20Edge-orange.svg)](#安装方式)
[![Manifest V3](https://img.shields.io/badge/Extension-Manifest%20V3%20%2B%20Userscript-brightgreen.svg)](#项目结构)

自动将桌面浏览器版 Google Gemini（`https://gemini.google.com/`）的**思考强度（Thinking level）**固定为 **`High`（高）**。  
提供 **油猴脚本（Userscript）** 与 **浏览器原生扩展（Manifest V3）** 两种形态，开箱即用，兼容 Firefox、Chrome 与 Edge。

---

## 为什么需要它？

在 Gemini 网页版中，新建对话或刷新页面时，选择器经常会回到 `Auto`（自动选模型）或较低的思考强度，每次都要手动点开菜单重新切到 `High`。本工具会在页面加载、新建对话、路由切换或状态重置时**静默自动切回 `High`**，告别重复点击。

---

## 核心特性

- **自动离开 `Auto` 并锁定 `High`**：检测到模型处于 `Auto`（Adapts to your needs）时，默认自动切到 `Deeper analysis (Neon)` 并将 `Thinking level` 设为 `High`（若账号未解锁 `Neon`，会自动兜底选择第一个可用的非 `Auto` 模型）。
- **尊重手动模型选择**：手动切换到 `Everyday help (Helium)` 等其他支持思考强度的模型时，不会强行改回 `Neon`，仍会自动保持 `High` 思考强度（也可按需开启强制固定模型）。
- **静默无闪烁切换**：切换菜单时自动隐藏浮层并在完成后立刻恢复，不干扰输入焦点。
- **多语言界面兼容**：支持英文、简体中文、繁体中文、德文、日文等 Gemini 网页 UI，兼容子菜单、内联菜单及独立思考强度按钮。
- **两种锁定策略**：
  - **始终固定（默认）**：打开页面、新建对话或强度重置后自动切回 `High`。
  - **仅新对话自动设置**：仅在打开/新建对话时设为 `High`，允许当前对话内临时手动改档。
- **隐私友好与最小权限**：纯本地运行，无任何网络请求与数据上报；浏览器扩展仅申请 `storage` 权限且仅作用于 `https://gemini.google.com/*`。

---

## 安装方式

### 方式一：油猴脚本（推荐，Firefox / Chrome / Edge 通用）

Firefox 正式版默认不允许永久安装未签名本地扩展，使用油猴脚本**重启不掉、无需签名、跨浏览器通用**：

1. 安装脚本管理器扩展：
   - Firefox：[Violentmonkey（暴力猴）](https://addons.mozilla.org/firefox/addon/violentmonkey/) 或 [Tampermonkey（篡改猴）](https://addons.mozilla.org/firefox/addon/tampermonkey/)
   - Chrome / Edge：在对应商店安装 **Tampermonkey** 或 **Violentmonkey**
2. 点击下方链接一键安装（或在脚本管理器中点击「新建脚本」，复制 [`userscript/gemini-high-thinking-lock.user.js`](./userscript/gemini-high-thinking-lock.user.js) 全部内容并保存）：
   - 👉 **[点击一键安装油猴脚本（Raw）](https://raw.githubusercontent.com/CL-matt/gemini-high-thinking-loc/main/userscript/gemini-high-thinking-lock.user.js)**
3. 打开或刷新 `https://gemini.google.com/` 即可自动生效。

点击浏览器右上角脚本管理器图标，可在菜单中随时调整：
- 立即切换为目标思考强度
- 启用 / 暂停自动锁定
- 切换锁定模式（始终固定 / 仅新对话）
- 设置遇到 `Auto` 时切换的目标模型（默认 `Neon`，可改为 `Helium` 等）
- 强制固定模型（可选）
- 设置目标思考强度（`high` / `medium` / `low` / `extra`）
- 一键复制页面诊断信息 / 开启调试日志

---

### 方式二：Firefox 原生扩展

- **快速试用（临时加载，重启 Firefox 后需重新载入）**：
  1. 地址栏输入 `about:debugging#/runtime/this-firefox`
  2. 点击 **临时载入附加组件...（Load Temporary Add-on...）**
  3. 选择根目录的 [`manifest.json`](./manifest.json) 或 [`dist/gemini-high-thinking-lock-firefox.xpi`](./dist/gemini-high-thinking-lock-firefox.xpi)
- **永久安装（二选一）**：
  - **Firefox Developer Edition / Nightly**：在 `about:config` 将 `xpinstall.signatures.required` 设为 `false`，将 `dist/gemini-high-thinking-lock-firefox.xpi` 拖入火狐窗口安装。
  - **Firefox 正式版**：上传 `dist/gemini-high-thinking-lock-firefox.xpi` 至 [Mozilla Add-on Developer Hub](https://addons.mozilla.org/developers/) 选择 **自行分发（On your own / Unlisted）** 免费自动签名后安装。

---

### 方式三：Chrome / Edge 原生扩展

1. 打开扩展管理页：Chrome 访问 `chrome://extensions/`，Edge 访问 `edge://extensions/`。
2. 开启 **开发者模式（Developer mode）**。
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择本仓库根目录。
4. 刷新 `https://gemini.google.com/` 即可生效（通过 Chrome / Edge 安装的桌面 PWA 窗口同样生效）。

---

## 项目结构

```text
.
├── manifest.json                              # Manifest V3 配置（兼容 Firefox Gecko & Chrome/Edge）
├── content.js                                 # 原生扩展内容脚本
├── popup.html / popup.css / popup.js          # 原生扩展弹窗设置界面
├── icons/                                     # 扩展图标 (16 / 48 / 128 px)
├── userscript/
│   └── gemini-high-thinking-lock.user.js      # 独立油猴脚本（Violentmonkey / Tampermonkey）
├── dist/
│   └── gemini-high-thinking-lock-firefox.xpi  # 预打包的 Firefox 扩展安装包
├── LICENSE                                    # MIT + NO CLAUDE License (MITNC-1.0)
└── README.md
```

---

## 故障排查

如果 Google 调整 Gemini 页面结构导致未自动切换：

1. **油猴版**：点击油猴图标 → **📋 复制页面诊断信息**。
2. **原生扩展版**：点击扩展图标 → 点击右下角 **复制诊断**。
3. 诊断信息仅包含按钮的标签、属性与菜单结构（**不含任何对话内容**），可结合 `F12` 控制台的 `[Gemini High Lock]` 日志提交 Issue 快速修复。

---

## 开源协议 / License

本项目采用 **[MIT + NO CLAUDE License (MITNC-1.0)](./LICENSE)**（`SPDX-License-Identifier: LicenseRef-MITNC-1.0`）。 Fk u anthropic!

> 本协议属于 Source-Available 许可：向除第 2 条定义的受限主体（Excluded Party）之外的所有个人与组织授予与 MIT 相同的自由使用、修改、分发与商用权限，同时明确保留针对受限主体的所有权利。完整条款请参阅 [LICENSE](./LICENSE)。
