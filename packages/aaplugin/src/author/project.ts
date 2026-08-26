import {
  createKernelProject,
  ProjectConfigError,
  runKernelProject,
} from '@aaplugin/core';
import type {
  BuildReport,
  CreateProjectOptions,
  Project,
  RunProjectOptions,
} from '@aaplugin/core/author';
import { version } from '../ecosystem/framework-version.js';

export { ProjectConfigError };

/** 创建绑定同一工程身份且只执行 Kernel BuildSession 的 Project。 */
export function createProject(options: CreateProjectOptions = {}): Project {
  return createKernelProject(options, version);
}

/** createProject(...).run(...) 的无逻辑 convenience。 */
export function runProject(options: RunProjectOptions = {}): Promise<BuildReport> {
  return runKernelProject(options, version);
}
