import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { PlatformIntegrationDescription } from '../../contracts/integrations.js';
import type { PackageCandidate } from '../../contracts/packages.js';
import type { DiagnosticService } from '../../contracts/services.js';
import { nodeRuntimeArtifactPath, nodeRuntimeLicensesArtifactPath } from './paths.js';
import { platformSupportsNodeRuntime, type BuiltNodeRuntime } from './provider.js';

/** 验证 Core 已编译的每个入口原样存在于主交付候选中。 */
export async function validateNodeRuntimeCandidate(
  candidate: PackageCandidate,
  platform: PlatformIntegrationDescription,
  runtime: BuiltNodeRuntime | undefined,
  diagnostics: DiagnosticService,
): Promise<void> {
  if (candidate.unit.role !== 'primary' || runtime === undefined || !platformSupportsNodeRuntime(platform))
    return;
  /** 只用 Platform 声明的相对目录，不观察平台名称。 */
  const directory = platform.capabilities?.nodeRuntime?.directory;
  const expected = runtime.entries.flatMap(entry => [
    { path: nodeRuntimeArtifactPath(entry.id, directory), asset: entry.main, mode: entry.kind === 'executable' ? 0o755 : 0o644 },
    ...(entry.licenses === undefined ? [] : [{ path: nodeRuntimeLicensesArtifactPath(entry.id, directory), asset: entry.licenses, mode: 0o644 }]),
  ]);
  const mappings = new Map(candidate.unit.assets.map(asset => [asset.path, asset]));
  for (const entry of expected) {
    /** mapping 必须继承当前 Built State 的同一引用，不能只伪造路径或 owner 文本。 */
    const mapping = mappings.get(entry.path);
    let valid = mapping?.owner === 'framework:node-runtime' && mapping.asset === entry.asset;
    if (valid) {
      try {
        const stat = await fs.lstat(path.join(candidate.root, ...entry.path.split('/')));
        valid = stat.isFile() && !stat.isSymbolicLink() && (stat.mode & 0o777) === entry.mode;
      } catch {
        valid = false;
      }
    }
    if (!valid) {
      diagnostics.report({
        code: 'RUNTIME_PACKAGE_ENTRY_INVALID',
        severity: 'error',
        message: `Runtime Asset "${entry.path}" must preserve its compiled reference, owner and mode.`,
        location: { path: entry.path },
      });
    }
  }
}
