import { safeRelativePath } from '../security/path-policy.js';

/** 校验以 ./ 开始的 Plugin 引用；允许单个目录尾斜线，不折叠路径。 */
export function isSafePluginReference(reference: string): boolean {
  if (!reference.startsWith('./'))
    return false;
  try {
    safeRelativePath(reference.slice(2).replace(/\/$/u, ''));
    return true;
  } catch {
    return false;
  }
}

/** 精确查询候选文件；目录前缀不算命中。 */
export function packageFileExists(assets: ReadonlySet<string>, relative: string): boolean {
  return assets.has(relative);
}

/** 查询包含文件的精确目录；调用方独占文件或目录的业务选择。 */
export function packageDirectoryExists(assets: ReadonlySet<string>, relative: string): boolean {
  const prefix = relative.replace(/\/$/u, '') + '/';
  return [...assets].some(asset => asset.startsWith(prefix));
}
