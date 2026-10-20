# 发布独立版本化的公开 package

> [English version](release.md)

AAPlugin 有九个独立版本化的公开 npm package：主包、六个 Platform package 与 Hooks/MCP Extension。Core、Test、Docs、Playground 均为私有 package，绝不能发布。

beta 期间的破坏性源码修改不自动提升 package、lifecycle API 或 BuildReport schema 版本。下一次实际发布的版本由维护者另行决定；npm 不允许覆盖已经发布的同名同版本。需要让 Changelog Action 准备版本 PR 时使用 Changesets；手动准备 beta 时，直接维护受影响包的版本和 CHANGELOG、同步公开版本快照，不为这些已经记录的变更保留普通或空 Changeset。

仓库工具链要求 Node.js `^22.18.0 || >=24.11.0`；已发布 package 另行支持 `^20.19.0 || ^22.13.0 || >=23.5.0`。

## 通过 Action 准备版本

1. 使用版本 PR 流程时，指向 `main` 的功能 PR 为每个受影响的公开 package 提交 Changeset。
2. PR 创建或更新时，`Lint` 与 `Typecheck` Action 分别运行。
3. 功能 PR 合并到 `main` 后，`Changelog` 消费待处理 Changeset，创建或更新 `chore(release): version packages`。版本 PR 包含 package manifest 版本、changelog 与生成的公开版本快照，不会发布。
4. 审核独立版本升级是否符合预期后再合并版本 PR。
5. 稳定版本准备完成后，由维护者手工触发 `Release`。该 Action 读取已准备好的 manifest，不消费 Changeset，也不生成 CHANGELOG。

`Changelog` 需要通过 `GITHUB_TOKEN` 创建版本 PR，因此仓库必须启用 **Actions → General → Workflow permissions → Allow GitHub Actions to create and approve pull requests**。

## 准备 beta

本地 beta 流程不要求 Changeset，也不要求由 Action 创建版本 PR：

1. 在受影响的公开 package manifest 中设置维护者选定的 beta 版本。
2. 直接在各包 `CHANGELOG.md` 中写入对应版本的变更说明。
3. 执行 `pnpm run versions:sync`，并按需更新 lockfile。
4. review 并提交这些改动；移除会重复安排同一手动版本的 Changeset，不添加空 Changeset 作为第二份记录。

在该已审阅 Revision 上检查 pnpm 的无写入计划：

```bash
pnpm install --frozen-lockfile
pnpm run publish:beta:dry-run
```

确认计划正确后，获得 npm 权限的维护者在本地执行：

```bash
pnpm run publish:beta
```

两个命令都刻意使用 npm `latest`，这样 AAPlugin 尚无稳定版时，无 tag 安装会解析到当前 beta。dry-run 除 `--dry-run` 外必须与真实命令一致；它不会额外写入第二个 `beta` dist-tag。

若 npm 要求命令行一次性验证码，追加 `--otp <OTP>`。根命令会构建 workspace，随后用 pnpm 递归发布公开 workspace。由于根构建已经产出内容，发布阶段会跳过重复的 package lifecycle scripts。pnpm 会为每个公开 package 打包，并将仓库中的 `workspace:^` peer range 改写为普通已发布范围。

## 发布稳定版

先准备并合并稳定版版本 PR；若启用过 Changesets prerelease mode，则先退出。随后从 `main` 手动触发 `Release` Action。该 Action 拒绝 prerelease 版本，并使用同一套递归公开 workspace 发布命令写入 npm `latest`。发布依赖已准备好的 manifest 版本，不要求 Changeset 文件仍然存在。

`Release` 有意保持手动：它使用仓库的 `NPM_TOKEN` secret，但绝不因 PR 或 push 自动触发；它不会创建 Git Tag、GitHub Release，也不会执行独立 dist-tag 修改。

## 安全规则

- 绝不发布私有 `@aaplugin/core`、`@aaplugin/test`、`@aaplugin/docs` 或 `@aaplugin/playground`；根发布脚本只筛选 `@aaplugin/kit`、`@aaplugin/platform-*` 与 `@aaplugin/extension-*`。
- 不用 `npm unpublish` 恢复失败发布。
- 未另获授权时，不创建 Tag 或 GitHub Release。
- npm 中已存在精确版本时，让 pnpm 报告并跳过；若需要改变该 package 内容，先升级版本再重试。
- 官方 Platform/Extension manifest 中必须保持 `@aaplugin/kit: workspace:^`；打包 peer range 改写由 pnpm 负责。
- 涉及行为、package 边界、Docs 或 Playground 的改动应运行 `pnpm run test` 与 `pnpm run docs:check`。PR Action 有意只保留 lint 与 typecheck。
