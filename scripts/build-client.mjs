#!/usr/bin/env node
/**
 * 零依赖前端打包器：把 `client-src/*.js` 按确定性顺序拼接为 DSH 浏览器侧 lazy-CJS bundle `client.js`。
 *
 * 用法：
 *   node scripts/build-client.mjs          # 生成/覆盖 client.js
 *   node scripts/build-client.mjs --check  # 校验 client.js 与 client-src/ 是否逐字节同步
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_FILE = resolve(ROOT, 'client.js')
const PACKAGE_NAME = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')).name

const PARTS = [
  'client-src/i18n.js',
  'client-src/styles.js',
  'client-src/catalog.js',
  'client-src/browser.js',
  'client-src/settings-section.js',
  'client-src/composer-capsule.js',
  'client-src/review-row.js',
  'client-src/entry.js',
]

function indent(text, spaces = 4) {
  const pad = ' '.repeat(spaces)
  return text
    .replace(/\r\n/g, '\n')
    .trimEnd()
    .split('\n')
    .map(line => (line.length === 0 ? '' : `${pad}${line}`))
    .join('\n')
}

export function buildClientSource() {
  const sections = PARTS.map(relPath => {
    const raw = readFileSync(resolve(ROOT, relPath), 'utf8')
    return `    // ---- ${relPath} ----\n${indent(raw, 4)}`
  })

  return [
    '// GENERATED FILE — DO NOT EDIT DIRECTLY.',
    '// Edit modules in client-src/ and run `npm run build:client`.',
    '//',
    '// consult-advisor 的浏览器半边：设置页「顾问」小节 + 对话框底部「顾问」胶囊与悬浮控制面板。',
    '// 零外部打包依赖，手写 lazy-CJS bundle（window.__ModuleLoader__.load），只 require(\'react\')。',
    'window.__ModuleLoader__.load({',
    `  id: '${PACKAGE_NAME}',`,
    '  factory(require) {',
    '    var module = { exports: {} }',
    '    var exports = module.exports',
    '',
    sections.join('\n\n'),
    '',
    '    return module.exports',
    '  },',
    '})',
    '',
  ].join('\n')
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const checkOnly = process.argv.includes('--check')
  const built = buildClientSource()
  if (checkOnly) {
    let existing = ''
    try {
      existing = readFileSync(OUT_FILE, 'utf8').replace(/\r\n/g, '\n')
    } catch {
      console.error('consult-advisor: client.js missing. Run `npm run build:client`.')
      process.exit(1)
    }
    if (existing !== built) {
      console.error('consult-advisor: client.js is out of sync with client-src/. Run `npm run build:client`.')
      process.exit(1)
    }
    console.log('consult-advisor: client.js is in sync with client-src/.')
  } else {
    writeFileSync(OUT_FILE, built, 'utf8')
    console.log(`consult-advisor: built client.js from ${PARTS.length} modules (${Buffer.byteLength(built, 'utf8')} bytes).`)
  }
}
