import { promises as fs } from 'node:fs';
import path from 'node:path';

/** 为复制的构建产物提供声明的生产依赖；独立 tarball 测试另行验证真实安装。 */
export async function linkRuntimeDependencies(sourceRoot: string, destinationRoot: string): Promise<void> {
  const manifest = JSON.parse(await fs.readFile(path.join(sourceRoot, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
  };
  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    const source = await fs.realpath(path.join(sourceRoot, 'node_modules', dependency));
    const destination = path.join(destinationRoot, 'node_modules', dependency);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.symlink(source, destination, 'dir');
  }
}
