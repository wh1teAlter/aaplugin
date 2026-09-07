import { safeRelativePath, sourceCollisionKey } from './path-policy.js';

/** 输出树逐段登记文件和隐含目录；拒绝大小写、NFC 与文件/目录冲突。 */
export class OutputPathRegistry {
  readonly #entries = new Map<string, { readonly path: string; readonly type: 'file' | 'directory' }>();

  /** 原子预检后登记文件路径，失败不会占用任何父目录。 */
  reserve(value: unknown): string {
    const safe = safeRelativePath(value);
    const segments = safe.split('/');
    const additions: { readonly path: string; readonly type: 'file' | 'directory' }[] = [];
    for (let index = 0; index < segments.length; index += 1) {
      const current = segments.slice(0, index + 1).join('/');
      const type = index === segments.length - 1 ? 'file' : 'directory';
      const existing = this.#entries.get(sourceCollisionKey(current));
      if (existing !== undefined && (existing.path !== current || existing.type !== type || type === 'file'))
        throw new TypeError('Output path collides or has a file/directory conflict: ' + safe + '.');
      additions.push({ path: current, type });
    }
    for (const entry of additions)
      this.#entries.set(sourceCollisionKey(entry.path), entry);
    return safe;
  }
}
