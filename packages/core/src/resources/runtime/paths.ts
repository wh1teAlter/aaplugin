import { safeRelativePath } from '../../security/path-policy.js';

/** Runtime entry ID 与其他 Core 稳定资源 ID 使用相同 lowercase-kebab 规则。 */
const RUNTIME_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** 验证公开路径 helper 不会把任意文本变成 Package 路径。 */
function runtimeId(id: string): string {
  if (typeof id !== 'string' || !RUNTIME_ID.test(id))
    throw new TypeError('Runtime entry id must use lowercase kebab-case.');
  return id;
}

/** 返回默认目录中的 Runtime 主 Bundle 路径。 */
export function nodeRuntimeArtifactPath(id: string): `runtime/${string}/main.mjs`;
/** 返回 Platform 声明目录中的 Runtime 主 Bundle 路径。 */
export function nodeRuntimeArtifactPath(id: string, directory: string | undefined): `${string}/${string}/main.mjs`;
/** @returns 相对主交付单元根目录的安全 Runtime 路径。 */
export function nodeRuntimeArtifactPath(id: string, directory = 'runtime'): `${string}/${string}/main.mjs` {
  return `${safeRelativePath(directory)}/${runtimeId(id)}/main.mjs`;
}

/** 返回默认 Runtime 目录中的相邻第三方许可证路径。 */
export function nodeRuntimeLicensesArtifactPath(id: string): `runtime/${string}/THIRD_PARTY_LICENSES.txt`;
/** 返回 Platform 声明目录中的相邻第三方许可证路径。 */
export function nodeRuntimeLicensesArtifactPath(id: string, directory: string | undefined): `${string}/${string}/THIRD_PARTY_LICENSES.txt`;
/** @returns 与主 Bundle 使用相同交付目录的安全许可证路径。 */
export function nodeRuntimeLicensesArtifactPath(id: string, directory = 'runtime'): `${string}/${string}/THIRD_PARTY_LICENSES.txt` {
  return `${safeRelativePath(directory)}/${runtimeId(id)}/THIRD_PARTY_LICENSES.txt`;
}
