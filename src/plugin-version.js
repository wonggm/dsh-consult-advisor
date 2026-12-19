/**
 * 插件版本号（决策日志的归属维度）。
 *
 * 为什么需要它
 * ------------
 * 决策日志是 append-only 的跨版本长历史：同一份 `decisions.jsonl` 里可能混着多个
 * 插件版本的记录。若不把「这条记录是哪一版插件写的」落盘，任何按版本的对照
 * （新版是否更容易输出耗尽、老配置是否还在触发输入裁剪）都无法事后拆分——
 * 只能靠时间戳猜，而时间戳会被轮转与迁移弄乱。
 *
 * 口径
 * ----
 * - 版本号取自本包自己的 `package.json`（与 npm 发行包同一份事实源），
 *   显式读取而不是写死常量，避免发版时忘记同步。
 * - 只接受 semver 形状；读不到或形状异常时回落 `unknown`——
 *   **`unknown` 是明确的「归属不明」，不是 0.0.0**，报告里必须单列。
 * - 结果按文件修改时间缓存在进程内：版本号不会自己变，但插件热替换后本模块可能
 *   留在进程里，只在首次加载时读一次会让之后的记录一直挂着旧版本号。
 */

import { readFileSync, statSync } from 'node:fs'

/** 允许落盘的版本号形状：semver 主次修订 + 可选 prerelease/build。 */
export const PLUGIN_VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

/** 归属不明时的显式取值（绝不写 `0.0.0` 之类的假版本）。 */
export const UNKNOWN_PLUGIN_VERSION = 'unknown'

/** 版本号最大长度（防御畸形 package.json）。 */
const MAX_VERSION_CHARS = 64

/** @type {{file: string, mtimeMs: number, version: string}|undefined} 进程内缓存（`undefined` 表示尚未读取）。 */
let cached

/**
 * 把任意输入规整成可落盘的版本号。
 * @param {unknown} value 原始值。
 * @returns {string} 合法版本号；否则 `unknown`。
 */
export function normalizePluginVersion(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_VERSION_CHARS) return UNKNOWN_PLUGIN_VERSION
  return PLUGIN_VERSION_RE.test(value) ? value : UNKNOWN_PLUGIN_VERSION
}

/**
 * 读取本插件的版本号。
 *
 * 读盘失败、JSON 损坏或版本号形状非法时一律回落 `unknown`：
 * 观测维度缺失不该让主流程失败。
 *
 * 按文件修改时间失效：插件热替换只换掉变了的模块，本模块没变就会留在进程里，
 * 版本号若只在首次加载时读一次，之后的记录会一直挂着旧版本号。
 * @param {URL|string} [file] 版本来源文件；默认是本包的 `package.json`。
 * @returns {string} 版本号或 `unknown`。
 */
export function pluginVersion(file = new URL('../package.json', import.meta.url)) {
  try {
    const key = String(file)
    const mtimeMs = statSync(file).mtimeMs
    if (cached !== undefined && cached.file === key && cached.mtimeMs === mtimeMs) return cached.version
    const raw = readFileSync(file, 'utf8')
    const parsed = JSON.parse(raw)
    cached = { file: key, mtimeMs, version: normalizePluginVersion(parsed?.version) }
  } catch {
    // 读不到就不缓存：下一次调用重新读盘。
    cached = undefined
    return UNKNOWN_PLUGIN_VERSION
  }
  return cached.version
}
