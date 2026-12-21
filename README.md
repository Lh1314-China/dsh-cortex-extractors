# dsh-cortex-extractors

Optional OCR/ASR adapter for cortex. It is a **separate bundle**, not part of `dsh-cortex`.

- Calls only an explicitly configured local command.
- Never downloads a model.
- Accepts only `file://` inputs.
- Fails closed when no command is configured.

> **Use 0.2.1 or newer.** Releases 0.1.8 / 0.1.9 / 0.2.0 exported `Config = null` when
> `@deepseek-ai/schemastery` could not be resolved from the plugin's own path (typical for
> `link:` installs). The host then crashed while reading settings
> (`Cannot use 'in' operator to search for 'toJSON' in null`), the desktop welcome RPC failed,
> and **DSH could not start at all** (`desktop welcome: Web RPC failed`).
> 0.2.1 resolves the schema through the running profile and falls back to `Config = undefined`
> instead of `null`. See [CHANGELOG.md](./CHANGELOG.md).

## Install

Use the Harness plugin manager with this directory, then configure:

Windows OCR is the default OCR provider; no model is downloaded. It upscales small images (up to 1600px wide) before recognition and falls back to the original image on preprocessing failure. Disable with `ocrPreprocess: false`.

Windows OCR now also returns word bounding boxes and honors `ocrLayout` / the UI Layout selector:
`auto` detects two columns, `two-column` splits words at the page midpoint, and full-width
footers/headers stay whole. `single` and `handwriting` keep top-to-bottom order.

Tesseract is available as an explicit provider (it is not the default):

```yaml
ocrProvider: tesseract
tesseractLanguage: chi_sim+eng
tesseractPath: 'C:/Program Files/Tesseract-OCR/tesseract.exe'
tessdataPath: 'C:/Users/<you>/AppData/Local/cortex-extractors/tessdata'
ocrLayout: auto            # auto / single / two-column / handwriting
```

`two-column` reads Tesseract TSV coordinates and emits the left column before the right;
`auto` only chooses it when two populated columns are separated by a gutter. `single` keeps
plain top-to-bottom order. `handwriting` switches Tesseract to page mode 6.

### Optional PaddleOCR layout/handwriting bridge

For real layout or handwriting models, install `paddleocr` + `paddlepaddle` yourself and point
the plugin at a **local model root** containing the detection and recognition folders. The
bridge refuses to run when the folders are missing; DSH never downloads a model implicitly.

```yaml
ocrProvider: paddleocr
paddleocrPython: 'python'
paddleocrModelDir: 'C:/Users/<you>/.paddlex/official_models'
ocrLayout: handwriting     # or auto / two-column
```

The root should contain e.g. `PP-OCRv6_medium_det` and `PP-OCRv6_medium_rec` (or a supported
v5/v4 pair). The bridge uses CPU with oneDNN disabled for compatibility. The optional bridge is
`lib/paddleocr_bridge.py`; it is not executed by the default install.

Acceptance run: synthetic KaiTi handwriting-style image produced
`手写测试 / 用户喜欢米饭 / 今天也要好好学技术` with the real PaddleOCR model. This is not a
human-handwriting benchmark.

Whisper.cpp is available as an explicit ASR provider; the model file must be placed manually:

```yaml
asrProvider: whisper-cpp
whisperPath: 'C:/tools/whisper/whisper-cli.exe'
whisperModel: 'C:/models/ggml-small.bin'
whisperLanguage: zh
whisperPrompt: '助手 米饭 用户'
asrReplacements: ['图形=图像']
# Optional: output temp directory; defaults to <cwd>/.cortex-extractors-tmp
tmpDir: 'C:/path/to/writable/tmp'
```

For a command-based OCR/ASR engine, override:

```yaml
ocrProvider: 'command'
ocrCommand: 'C:/tools/tesseract/tesseract.exe'
ocrArgs: ['{file}', 'stdout', '-l', '{language}']
asrCommand: 'C:/tools/whisper/whisper-cli.exe'
asrArgs: ['-f', '{file}', '-otxt']
```

`{file}` is replaced with the decoded local path; `{language}` with the optional tool argument.

## Tool

`cortex_extract_text`

```json
{"uri":"file:///C:/tmp/frame.png","mode":"ocr","language":"chi_sim"}
```

Optional linkage: pass an explicit target `traceId`; the extracted text is written as a **derived trace** and linked by metadata, without mutating the target.

```json
{"uri":"file:///C:/tmp/frame.png","mode":"ocr","traceId":"trc_target"}
```

## Test

测试用例只在源码仓库里（发布包不含 `test/`）：

```powershell
# 在仓库根目录运行
node --test test/*.test.js
```

The test uses a fake engine; it does not download or run a real OCR/ASR model.

## Boundaries

- No model download.
- No automatic engine installation.
- No HTTP input.
- No main-cortex dependency.
- Text extraction quality depends on the configured engine.

## 能力与边界

**它能干什么。** 一个工具 `cortex_extract_text`：给一个 `file://` 本地路径 + `mode`（`ocr` / `asr`），按配置好的引擎取文字，可选带 `traceId` 把结果写成**派生 trace** 并挂回原 trace（原 trace 不改）。四条引擎线：Windows OCR（默认，系统自带，小图先放大到 1600px 再识别，给词框，支持 `auto` / `two-column` / `single` / `handwriting` 版式）、Tesseract（显式开启，读 TSV 坐标做分栏）、PaddleOCR 桥（显式本地模型目录，CPU 跑，用来处理真实版式与手写）、Whisper.cpp（显式模型文件，中文 ASR）。另留 `command` 直通口，任何本地命令都能接。

**它不干什么。** 不下载模型、不自动装引擎、不收 `http` 输入、不依赖主 cortex 运行、不保证识别质量（质量取决于你配的引擎）。

**需要什么依赖。** Windows OCR 要系统 OCR 组件；Tesseract 要 `tesseract.exe` + `chi_sim` 语言包；PaddleOCR 要自己装 `paddleocr` + `paddlepaddle` 并准备本地模型目录；Whisper 要 `whisper-cli.exe` + `ggml-*.bin`。桥用 Python。

**没有依赖时降级成什么。** 没配命令就**直接报错**（`<mode> is not configured`），fail closed，不悄悄返回空串；非 `file://` 一律拒绝；预处理失败退回原图再识别；PaddleOCR 模型目录缺失时拒绝运行；测试用假引擎，不下载也不跑真模型。

## Compatibility

- Node.js **>=24**.
- DSH **>=0.2.1-rc.2 <0.5.0**（以 `package.json` 的 `engines.dsh` 为准）；已在 **0.2.2-rc.3** 与 **0.3.0-rc.4** 上实测：从 npm 安装、加载、工具注册正常。
- The published package ships no `test/` or `bench/`; source tests live in the repository.

## Engines and layout

See [docs/engines.md](./docs/engines.md) for providers, model directories, layout behavior and failure modes.

Check what this machine already has before installing anything:

```powershell
.\scripts\check-env.ps1
```

It prints the Windows OCR recognizer languages, Tesseract, whisper.cpp and PaddleOCR. It never downloads anything and never changes configuration. Windows OCR is the default provider and needs no install; the others are optional, this package does not bundle them, and the script prints where to get each one.

