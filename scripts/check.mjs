#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'data') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(m?js)$/.test(entry.name)) files.push(full);
  }
}

for (const dir of ['server', 'public/js', 'scripts']) walk(path.join(root, dir));
let failed = 0;
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  try {
    if (typeof vm.SourceTextModule === 'function') {
      // 只编译不执行，检查 ESM 语法
      new vm.SourceTextModule(source, { identifier: file });
    } else {
      // 无 SourceTextModule 时退化为函数体编译（跳过 import/export 行）
      const stripped = source.replace(/^\s*(import|export)\b.*$/gm, '');
      new vm.Script(stripped, { filename: file });
    }
    console.log(`✓ ${path.relative(root, file)}`);
  } catch (err) {
    failed += 1;
    console.error(`✗ ${path.relative(root, file)}\n${err.message}`);
  }
}

const spec = JSON.parse(fs.readFileSync(path.join(root, 'server', 'spec.json'), 'utf8'));
const ids = new Set();
for (const e of spec.endpoints) {
  if (!e.id || !e.method || !e.path) throw new Error('spec 缺少字段');
  if (ids.has(e.id)) throw new Error(`spec 重复 id: ${e.id}`);
  ids.add(e.id);
}
console.log(`\n内部功能注册表：校验通过`);
console.log(`文件检查：${files.length} 个，失败 ${failed} 个`);
process.exit(failed ? 1 : 0);
