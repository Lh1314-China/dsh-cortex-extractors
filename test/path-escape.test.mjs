// 2026-12-11（第二轮复审 P1）：白名单里放一个 junction 就能以字面前缀通过。
// 现在 realpath 后再比较；建不了 junction 的环境跳过（不是被测代码的责任）。
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isPathAllowed } from '../lib/extractor.js';

test('白名单目录里的 junction 指向外面：拒绝', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ext-root-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ext-out-'));
  try {
    const file = path.join(outside, 'secret.png');
    fs.writeFileSync(file, 'x');
    const link = path.join(root, 'jump');
    try {
      fs.symlinkSync(outside, link, 'junction');
    } catch {
      return;
    }
    assert.equal(isPathAllowed(path.join(link, 'secret.png'), [root]), false);
    // 直接路径仍放行
    assert.equal(isPathAllowed(path.join(outside, 'secret.png'), [outside]), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});
