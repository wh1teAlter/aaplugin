import path from 'node:path';
import type { ValidatePackageContext } from '../contracts/packages.js';
import { safeRelativePath } from '../security/path-policy.js';

/**
 * 校验 Platform 实际发现的 Skill 是否满足 `../../runtime/<id>/main.mjs` 约定。
 *
 * Platform 指定自己的 Skill discovery root；此 helper 不解释正文或私有 payload。
 * Core 的 candidate materializer 独立验证物理文件、权限和 Asset 完整性。
 *
 * @param context 当前 Platform candidate 校验窗口。
 * @param options Platform 拥有的 discovery 范围；packageRoot 用于嵌套 Marketplace Plugin。
 */
export function validateNodeRuntimeSkillReferences(
  context: ValidatePackageContext,
  options: { readonly skillsDirectory: string; readonly packageRoot?: string; readonly recursive?: boolean; readonly rootSkill?: boolean },
): void {
  /** 根目录来自 Platform 的已知布局，禁止用规范化掩盖不安全输入。 */
  const packageRoot = safeRelativePath(options.packageRoot ?? '', { allowEmpty: true });
  const prefix = packageRoot.length === 0 ? '' : `${packageRoot}/`;
  const skillPrefix = `${prefix}${safeRelativePath(options.skillsDirectory)}/`;
  /** 只读取本 Plugin 继承的 Core Runtime，不把 Extension 的私有角色当成入口。 */
  const runtimes = context.candidate.unit.assets.filter(asset => asset.owner === 'framework:node-runtime'
    && asset.path.startsWith(prefix) && asset.path.endsWith('/main.mjs'));
  for (const skill of context.candidate.unit.assets) {
    const rootSkill = options.rootSkill && skill.path === `${prefix}SKILL.md`;
    if (!rootSkill && (!skill.path.startsWith(skillPrefix) || !skill.path.endsWith('/SKILL.md')))
      continue;
    if (!rootSkill && !options.recursive && skill.path.slice(skillPrefix.length).split('/').length !== 2)
      continue;
    for (const runtime of runtimes) {
      /** Runtime entry ID 来自 Core 已验证的入口路径。 */
      const id = path.posix.basename(path.posix.dirname(runtime.path));
      const reference = path.posix.join(path.posix.dirname(skill.path), '../../runtime', id, 'main.mjs');
      if (reference !== runtime.path) {
        context.diagnostics.report({
          code: 'RUNTIME_SKILL_REFERENCE_INVALID',
          severity: 'error',
          message: `Skill "${skill.path}" cannot resolve Runtime "${id}" through ../../runtime/${id}/main.mjs.`,
          location: { path: skill.path },
        });
      }
    }
  }
}
