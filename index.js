import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { runExtractor } from './lib/extractor.js';

export const name = 'cortex-extractors';
export const inject = ['tools'];

// 2026-12-11：状态自报。此前「跑的是哪一版」只能靠猜——profile 指向和进程里加载的
// 是不是同一版，没有出口。这里读自己的 package.json，版本即事实。
const OWN_PACKAGE = JSON.parse(readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'));

export function extractorStatus(config = {}) {
  const roots = Array.isArray(config.allowedRoots) ? config.allowedRoots.map(String) : [];
  return {
    name: OWN_PACKAGE.name,
    version: OWN_PACKAGE.version,
    // 2026-12-11（砚复审建议）：只回目录名与条数，不回绝对路径（会进工具结果与日志）。
    allowedRoots: roots.map((root) => String(root).split(/[\\/]/).filter(Boolean).pop() ?? ''),
    allowedRootCount: roots.length,
    providers: {
      ocr: config.ocrProvider ?? 'windows-ocr',
      asr: config.asrProvider ?? 'command',
      layout: config.ocrLayout ?? 'auto',
    },
    commands: {
      ocr: Boolean(String(config.ocrCommand ?? '').trim()),
      asr: Boolean(String(config.asrCommand ?? '').trim()),
    },
    limits: {
      timeoutMs: Number(config.timeoutMs) || 120000,
      maxChars: Number(config.maxChars) || 20000,
    },
  };
}

/**
 * Resolve `@deepseek-ai/schemastery`.
 *
 * A plugin installed as a link (or otherwise living outside the running
 * profile's node_modules) cannot resolve the harness' own packages from its
 * own location. Without a fallback the old code exported `Config = null`,
 * which crashed the host at startup: `settings.describe()` evaluates
 * `"toJSON" in schema`, and `null` throws
 * `TypeError: Cannot use 'in' operator to search for 'toJSON' in null`.
 * That failure surfaces as `desktop welcome: Web RPC failed` and DSH cannot
 * open at all. Never export `null` here; an absent schema is safe, `null` is
 * not.
 */
async function loadSchema() {
  try {
    const mod = await import('@deepseek-ai/schemastery');
    const schema = mod?.default ?? mod;
    if (typeof schema?.object === 'function') return schema;
  } catch {
    /* fall through to the profile anchor */
  }
  try {
    const profileDir = process.env.DSH_PROFILE_DIR;
    if (profileDir) {
      const loaded = createRequire(path.join(profileDir, 'package.json'))('@deepseek-ai/schemastery');
      const schema = loaded?.default ?? loaded;
      if (typeof schema?.object === 'function') return schema;
    }
  } catch {
    /* schema-less fallback below */
  }
  return null;
}

const Schema = await loadSchema();

export const Config = Schema ? Schema.object({
  ocrProvider: Schema.string().default('windows-ocr').description('OCR 来源：windows-ocr（默认）、tesseract、paddleocr 或 command'),
  ocrLanguage: Schema.string().default('zh-Hans').description('Windows OCR 语言标签'),
  ocrLayout: Schema.string().default('auto').description('OCR 版面顺序：auto、single、two-column 或 handwriting'),
  paddleocrPython: Schema.string().default('python').description('可选的本地 PaddleOCR 桥 Python 可执行文件'),
  paddleocrModelDir: Schema.string().default('').description('PaddleOCR 本地模型目录；paddleocr 源必填，不会自动下载'),
  ocrPreprocess: Schema.boolean().default(true).description('Windows OCR 前先高分辨率上采样（失败回退原图）'),
  tesseractPath: Schema.string().default('').description('Tesseract 可执行文件；留空自动找常见安装路径'),
  tesseractLanguage: Schema.string().default('chi_sim+eng').description('Tesseract 语言，例如 chi_sim+eng'),
  tessdataPath: Schema.string().default('').description('用户 tessdata 目录；留空自动找 LOCALAPPDATA/cortex-extractors/tessdata'),
  asrProvider: Schema.string().default('command').description('ASR 来源：command 或 whisper-cpp'),
  whisperPath: Schema.string().default('').description('whisper.cpp CLI 路径；留空自动找 LOCALAPPDATA/cortex-extractors／PATH'),
  whisperModel: Schema.string().default('').description('whisper.cpp 模型路径（必须手动放置）'),
  whisperLanguage: Schema.string().default('zh').description('whisper 语言，例如 zh'),
  whisperPrompt: Schema.string().default('').description('whisper 初始提示词；可放人名/专有词'),
  asrReplacements: Schema.array(Schema.string()).default([]).description('ASR 后处理术语表，格式：错词=正确词'),
  tmpDir: Schema.string().default('').description('whisper 输出临时目录；留空用工作区 .cortex-extractors-tmp'),
  ocrCommand: Schema.string().default('').description('OCR 可执行文件；留空表示使用 ocrProvider'),
  ocrArgs: Schema.array(Schema.string()).default([]).description('OCR 参数模板，支持 {file} 与 {language}'),
  asrCommand: Schema.string().default('').description('转写可执行文件；留空表示不启用转写'),
  asrArgs: Schema.array(Schema.string()).default([]).description('转写参数模板，支持 {file} 与 {language}'),
  timeoutMs: Schema.natural().default(120000).description('单次提取超时毫秒'),
  maxChars: Schema.natural().default(20000).description('返回文本上限'),
  allowedRoots: Schema.array(Schema.string()).default([]).description('允许提取的目录白名单；空数组=不限制（默认）'),
}) : undefined;

const TEXT_OUTPUT = Object.freeze({
  schema: {
    type: 'object',
    additionalProperties: true,
    properties: {
      text: { type: 'string' },
      mode: { type: 'string' },
      uri: { type: 'string' },
      bytes: { type: 'number' },
      truncated: { type: 'boolean' },
      targetTraceId: { type: 'string' },
      extractedTraceId: { type: 'string' },
    },
    required: ['text'],
  },
  render: (_args, value) => [{ type: 'text', text: value?.text ?? '' }],
});

export function apply(ctx, config = {}) {
  return ctx.effect(() => {
    const disposers = [];
    if (typeof ctx.provide === 'function') {
      const disposeService = ctx.provide('cortexExtractor', {
        extract: (args) => runExtractor(args, config),
        config: () => ({ ocrProvider: config.ocrProvider ?? 'windows-ocr', asrProvider: config.asrProvider ?? 'command', ocrLayout: config.ocrLayout ?? 'auto' }),
      });
      if (typeof disposeService === 'function') disposers.push(disposeService);
    }
    const disposeTool = ctx.tools.register({
      name: 'cortex_extract_text',
      description: 'Extract text from a local file:// input with an explicitly configured OCR/ASR command. Optionally ingest the text as a derived memory when traceId is provided. Never downloads a model.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          uri: { type: 'string', description: 'Local file:// URI' },
          mode: { type: 'string', enum: ['ocr', 'asr'], description: 'OCR for images, ASR for audio' },
          language: { type: 'string', description: 'Optional language hint passed as {language}' },
          layout: { type: 'string', enum: ['auto', 'single', 'two-column', 'handwriting'], description: 'Reading order: auto, single column, two columns, or handwriting mode' },
          traceId: { type: 'string', description: 'Optional target cortex trace; when set, the extracted text is stored as a derived memory' },
        },
        required: ['uri', 'mode'],
      },
      output: TEXT_OUTPUT,
      async execute(args) {
        const extracted = await runExtractor({ ...args, layout: args?.layout }, config);
        const traceId = String(args?.traceId ?? '').trim();
        if (!traceId) return extracted;
        const cortex = ctx.get?.('cortex');
        if (!cortex || typeof cortex.ingestExtractedText !== 'function') {
          throw new Error('cortex service is unavailable; run without traceId or enable dsh-cortex');
        }
        const ingested = cortex.ingestExtractedText({
          targetTraceId: traceId,
          text: extracted.text,
          uri: args.uri,
          mode: args.mode,
          engine: config?.ocrProvider || config?.asrProvider || 'command',
        });
        return { ...extracted, targetTraceId: ingested.targetTraceId, extractedTraceId: ingested.extractedTraceId };
      },
    });
    if (typeof disposeTool === 'function') disposers.push(disposeTool);
    const disposeStatus = ctx.tools.register({
      name: 'cortex_extractor_status',
      description: 'Report the loaded extractor plugin version, allowed roots and configured engines. Read-only; use it to confirm which build is actually running.',
      parameters: { type: 'object', additionalProperties: false, properties: {} },
      output: {
        schema: { type: 'object', additionalProperties: true, properties: { version: { type: 'string' } }, required: ['version'] },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      async execute() {
        return extractorStatus(config);
      },
    });
    if (typeof disposeStatus === 'function') disposers.push(disposeStatus);
    return () => { for (const dispose of disposers.reverse()) { try { dispose?.(); } catch { /* quiet */ } } };
  }, 'cortex-extractors');
}
