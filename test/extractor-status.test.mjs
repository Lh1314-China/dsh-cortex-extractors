// 2026-12-11：提取器的状态自报。以前「跑的是哪一版」没有出口——
// profile 指向和进程里加载的是不是同一版，只能猜。这条钉住：版本从自己的 package.json 读，不写死。
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extractorStatus } from '../index.js';

const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));

test('版本与 package.json 一致（从磁盘读，不写死）', () => {
  const status = extractorStatus({});
  assert.equal(status.version, pkg.version);
  assert.equal(status.name, pkg.name);
});

test('allowedRoots 只回目录名与条数（不回绝对路径）', () => {
  assert.deepEqual(extractorStatus({}).allowedRoots, []);
  assert.equal(extractorStatus({}).allowedRootCount, 0);
  const status = extractorStatus({ allowedRoots: ['C:/a', 'D:/b'] });
  assert.deepEqual(status.allowedRoots, ['a', 'b']);
  assert.equal(status.allowedRootCount, 2);
});

test('默认引擎与限制值可读', () => {
  const status = extractorStatus({});
  assert.equal(status.providers.ocr, 'windows-ocr');
  assert.equal(status.providers.asr, 'command');
  assert.equal(status.commands.ocr, false);
  assert.equal(status.limits.timeoutMs, 120000);
  assert.equal(status.limits.maxChars, 20000);
});
