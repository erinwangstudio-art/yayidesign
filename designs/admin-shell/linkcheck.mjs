#!/usr/bin/env node
/**
 * 校验「组件库 ↔ 页面」是否对齐。
 *
 *   node linkcheck.mjs
 *
 * 看四件事，只读不改：
 *   1. 页面之间、菜单里的 href 是否有死链
 *   2. <dc-import> 引用的组件是否存在
 *   3. 有没有页面没有菜单入口
 *   4. 组件库里有谁还没被任何页面用上
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PROJ = path.join(ROOT, 'project');
const KIT_PAGE = 'components';

const files = fs.readdirSync(PROJ).filter((n) => /\.dc\.html$/i.test(n)).sort();
const src = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(PROJ, f), 'utf8')]));

const canvas = JSON.parse(fs.readFileSync(path.join(PROJ, 'canvas.json'), 'utf8'));
const boards = canvas.boards || {};
const pageOf = (f) => (boards[f] && boards[f].page) || null;

const hrefs = (s) =>
  [...s.matchAll(/href="([^"#][^"]*\.dc\.html)"/g)]
    .map((m) => m[1].replace(/^\.\//, '').replace(/^\//, ''))
    .filter((h) => !h.includes('/'));

const imports = (s) => [...s.matchAll(/<dc-import\s+name="([^"]+)"/g)].map((m) => m[1] + '.dc.html');

const out = [];
let bad = 0;

// --- 1. 死链
out.push('链接检查');
for (const f of files) {
  const hs = [...new Set(hrefs(src[f]))];
  if (!hs.length) continue;
  for (const h of hs) {
    const ok = files.includes(h);
    if (!ok) bad++;
    out.push(`  ${ok ? '✓' : '✗'} ${f.padEnd(22)} → ${h}${ok ? '' : '   目标不存在'}`);
  }
}

// --- 2. 组件引用
out.push('');
out.push('组件引用');
const importCount = {};
const importedBy = new Set();
for (const f of files) {
  for (const c of [...new Set(imports(src[f]))]) {
    importCount[c] = (importCount[c] || 0) + 1;
    importedBy.add(c);
    const ok = files.includes(c);
    if (!ok) bad++;
    out.push(`  ${ok ? '✓' : '✗'} ${f.padEnd(22)} ⇢ ${c}${ok ? '' : '   组件不存在'}`);
  }
}

// --- 3. 菜单入口：在「引用了别处、且自己带 href」的组件里取被引用最多的
const navCandidates = Object.entries(importCount)
  .filter(([c]) => files.includes(c) && hrefs(src[c]).length > 0)
  .sort((a, b) => b[1] - a[1]);
const navFile = navCandidates[0];
const navTargets = navFile ? new Set(hrefs(src[navFile[0]])) : new Set();

out.push('');
out.push(`菜单入口（${navFile ? navFile[0] + '，被 ' + navFile[1] + ' 处引用' : '未检测到共享菜单'}）`);
for (const t of [...navTargets].sort()) out.push(`  ${files.includes(t) ? '✓' : '✗'} ${t}`);

// --- 4. 页面没入口 / 组件没人用
const pages = files.filter((f) => pageOf(f) !== KIT_PAGE && !importedBy.has(f));
const orphans = pages.filter((f) => !navTargets.has(f));
out.push('');
out.push(`没有被菜单指到的页面：${orphans.length ? '' : '无'}`);
for (const o of orphans) out.push(`  · ${o}`);

const kit = files.filter((f) => pageOf(f) === KIT_PAGE && !importedBy.has(f));
const unusedKit = kit.filter((f) => f !== (navFile && navFile[0]));
out.push('');
out.push(`组件库里还没被用上的：${unusedKit.length ? '' : '无'}`);
for (const u of unusedKit) out.push(`  · ${u}`);

out.push('');
out.push('组件使用次数');
for (const [c, n] of Object.entries(importCount).sort((a, b) => b[1] - a[1])) {
  const tag = c === (navFile && navFile[0]) ? '（全站菜单）' : '';
  out.push(`  ${c.padEnd(22)} ${n} 处${tag}`);
}

console.log(out.join('\n'));
console.log('');
console.log(bad ? `✗ ${bad} 处需要修` : '✓ 引用全部有效');
process.exit(bad ? 1 : 0);
