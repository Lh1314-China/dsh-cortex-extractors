// 2026-12-11（A 组，淬审查 P1）：提取器的路径白名单。
// 默认空数组 = 不限制（保持原行为）；配置了目录就只认这些目录。
// 关键是要证明「前缀相近但不是子目录」的路径不会被误放行：C:\work\attach2 ≠ C:\work\attach。
import { test } from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { isPathAllowed } from '../lib/extractor.js';

const root = path.resolve('C:/work/attach');
const inside = path.join(root, 'shot.png');
const sibling = path.resolve('C:/work/attach2/shot.png');
const elsewhere = path.resolve('C:/Users/other/secret.png');

test('没有配置白名单时不限制（默认行为不变）', () => {
  assert.equal(isPathAllowed(elsewhere, []), true);
  assert.equal(isPathAllowed(elsewhere, undefined), true);
});

test('配置白名单后，目录内的文件放行', () => {
  assert.equal(isPathAllowed(inside, [root]), true);
  assert.equal(isPathAllowed(root, [root]), true);
});

test('目录外拒绝，前缀相近的兄弟目录不误放行', () => {
  assert.equal(isPathAllowed(sibling, [root]), false, 'attach2 不在 attach 里');
  assert.equal(isPathAllowed(elsewhere, [root]), false);
});

test('多个白名单目录都生效', () => {
  const other = path.resolve('D:/inbox');
  assert.equal(isPathAllowed(path.join(other, 'x.png'), [root, other]), true);
  assert.equal(isPathAllowed(elsewhere, [root, other]), false);
});

test('Windows 上大小写不同但不越界仍放行', () => {
  if (process.platform !== 'win32') return;
  assert.equal(isPathAllowed(path.join(root.toUpperCase(), 'shot.png'), [root]), true);
});

test('空白字符串不构成白名单（不会把「空」当成根放行全盘）', () => {
  assert.equal(isPathAllowed(elsewhere, ['', '   ']), true, '空配置仍然是不限制');
});
