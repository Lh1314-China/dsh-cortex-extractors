# dsh-cortex-extractors · 插件介绍

> `dsh-cortex` 的可选提取器：把本地图片 / 音频里的文字读出来（OCR / ASR）。
> 当前版本 **0.3.10**，MIT。

它是**独立 bundle**，不是 `dsh-cortex` 的一部分。只调用你显式配置的本地命令，**从不下载模型**，只接受 `file://` 输入，没配置就 fail-closed。

---

## 1. 可移植性：路径与依赖

| 项 | 说明 |
|---|---|
| 绝对个人路径 | 源码里没有写死的本机路径（文档中的 `C:/Users/<you>/...` 是占位示例） |
| 运行时依赖 | **0 个 npm 运行时依赖** |
| 外部引擎 | 全部可选、由用户显式配置：Windows OCR（系统自带）/ Tesseract / PaddleOCR / whisper.cpp / 自定义命令 |
| 环境 | Node ≥ 24；DSH `>=0.2.1-rc.2 <0.5.0` |

> 历史提示：0.2.1 才修掉「`@deepseek-ai/schemastery` 解析失败导致 `Config = null`、DSH 起不来」的问题；请用 0.2.1+（当前 0.3.10 已含）。

---

## 2. 功能清单

### 工具

| 工具 | 作用 |
|---|---|
| `cortex_extract_text` | 对 `file://` 输入做 OCR（`mode: ocr`）或 ASR（`mode: asr`）；可传 `language` / `layout`；带 `traceId` 时把文本作为派生记忆写入 cortex |
| `cortex_extractor_status` | 只读：当前加载的版本、`allowedRoots` 的目录名与条数、引擎与限制值（上限 `timeoutMs` / `maxChars`） |

### OCR 来源

| Provider | 依赖 | 说明 |
|---|---|---|
| `windows-ocr`（默认） | Windows.Media.Ocr 语言包 | 小图先上采样（≤1600px 宽）再识别，失败回退原图；支持 `ocrLayout` 与版面 |
| `tesseract` | Tesseract + traineddata | 读 TSV 坐标做分栏；`single` / `two-column` / `handwriting` |
| `paddleocr`（本地桥） | `paddleocr` + `paddlepaddle` + 本地模型目录 | 真正版面/手写模型；模型目录缺文件就拒绝运行 |
| `command` | 你自己的可执行文件 | 传 `{file}` / `{language}`，自行负责顺序 |

### ASR 来源

| Provider | 依赖 | 说明 |
|---|---|---|
| `command` | 自定义命令 | 显式配置 `asrCommand` |
| `whisper-cpp` | whisper-cli + ggml 模型 | `whisperPath` / `whisperModel` 手动放置；支持 `whisperLanguage` / `whisperPrompt` / `asrReplacements`（错词=正确词） |

### 版面（`ocrLayout`）

- `auto`：检测到两栏才分栏，否则自上而下
- `single`：自上而下
- `two-column`：按页面中线分左右栏，跨栏页眉页脚放后面
- `handwriting`：自上而下；对 PaddleOCR 是手写导向模式（不保证）

### 安全与边界

- 只接受 `file://` 输入
- `allowedRoots` 白名单：先 `realpath` 再比较（堵 junction/symlink 逃逸）；目标存在却解析不了时 fail-close
- 提取结果带 `untrusted: true`
- 不下载模型；没配置命令时 fail-closed
- `timeoutMs`（默认 120000）/ `maxChars`（默认 20000）限制

---

## 3. 面板

**没有侧栏面板**（不提供 `client.js`）。通过工具与 profile 配置使用；界面字段由 host 的设置页按 Schema 展示。

---

## 4. 配置

默认配置就能用 Windows OCR；其它引擎按需打开：

```yaml
- id: cortex-extractors
  name: dsh-cortex-extractors
  config:
    ocrProvider: windows-ocr      # windows-ocr | tesseract | paddleocr | command
    ocrLanguage: zh-Hans
    ocrLayout: auto               # auto | single | two-column | handwriting
    ocrPreprocess: true
    # Tesseract
    tesseractPath: ''
    tesseractLanguage: chi_sim+eng
    tessdataPath: ''
    # PaddleOCR 本地桥（需自装 paddleocr/paddlepaddle）
    paddleocrPython: python
    paddleocrModelDir: ''
    # ASR
    asrProvider: command          # command | whisper-cpp
    whisperPath: ''
    whisperModel: ''
    whisperLanguage: zh
    whisperPrompt: ''
    asrReplacements: []
    # 白名单 / 限制
    # allowedRoots: []
    # timeoutMs: 120000
    # maxChars: 20000
```

完整字段见 `index.js` 的 Schema；引擎说明见 `docs/engines.md`。

---

## 5. 自检清单（安装后逐项打勾）

- [ ] `dsh plugin --profile <name> add dsh-cortex-extractors@latest` 成功，已装 `dsh-cortex-memory`
- [ ] 安装后重启 DSH，`cortex_extract_text` / `cortex_extractor_status` 工具出现
- [ ] `cortex_extractor_status` 回报的版本与 `package.json` 一致
- [ ] 用一张本地图片跑一次 `cortex_extract_text`（`file://` 路径）能出文字
- [ ] 设了 `allowedRoots` 时：白名单外的路径被拒；junction 逃逸被拒
- [ ] 未配命令的 `command` provider 报错而不是静默返回空
- [ ] 确认没有自动下载模型（`ocrProvider: paddleocr` 缺模型会明确拒绝）

---

## 6. 性能清单

- 没有公开的端到端基准数字（依赖本机 OCR/ASR 引擎与硬件）
- 有硬限制防止挂死：`timeoutMs` 默认 120000ms、`maxChars` 默认 20000
- Windows OCR 默认开启预处理（高分辨率上采样，失败回退原图）——可用 `ocrPreprocess: false` 关闭
- 仓库自带 `bench/ocr-asr-samples.md` 样例与 `test/` 覆盖

---

## 7. 能力偏向

**强在：**

- 可选、fail-closed、不下载模型、只认 `file://`
- 多引擎可插拔（Windows 系统 OCR 零依赖起步）
- 版面感知（两栏 / 手写 / 页脚页眉）
- 白名单 + realpath，边界清楚

**不主打：**

- 不是通用视觉模型（只做文本提取）
- 没有自己的 UI
- 手写识别依赖 PaddleOCR 模型，不保证
- 不在安装时自动准备任何引擎

---

## 8. 代码体量

| 范围 | 文件数 | 字节 | 说明 |
|---|---|---|---|
| git 跟踪 | 28 | 150,298（约 147 KB） | `index.js`、`lib/`、`locale/`、`docs/`、`test/`、`bench/`、`scripts/` |
| JS/MJS | 10 | 44,802 | ~1,005 行 |

主要文件：`index.js`（9.4 KB）、`lib/extractor.js`、`lib/layout.js`、`lib/paddleocr_bridge.py`、`lib/windows-ocr.ps1`、`locale/zh.json`、`locale/en.json`、`docs/engines.md`。

---

## 9. 配置所需

| | 需要什么 |
|---|---|
| **最小** | 装好本插件 + 已有 `dsh-cortex-memory`；Windows 自带 OCR 即可用 |
| **Tesseract** | 本机 Tesseract + traineddata（`tesseractPath` / `tessdataPath` 可留空自动找） |
| **PaddleOCR** | 自己 `pip install paddleocr paddlepaddle` + 本地模型目录（`paddleocrModelDir` 必填） |
| **whisper.cpp** | whisper-cli + 本地 ggml 模型（`whisperPath` / `whisperModel`） |
| **环境** | Node ≥ 24 · DSH `>=0.2.1-rc.2 <0.5.0` |

---

## 附：安装

```powershell
dsh plugin --profile desktop add dsh-cortex-extractors@latest
```
