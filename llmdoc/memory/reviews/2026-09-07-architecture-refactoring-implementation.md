# AAPlugin 架构重构实施与验收记录

状态：已完成设计核对 → 规格 → 任务 → 实施 → 双轴 code review；实现及文档交付到原仓库工作树。

后续版本策略修正：用户确认 beta 阶段无需为破坏性变更提升版本。生命周期/Contributor API 与 BuildReport schema 保持原值 `1`，九个公开包仍为 `1.0.0-beta.1`，本轮 major Changeset 已删除。下文现行行为说明已同步；此前审查提交中的版本升级属于历史状态。

本记录对应 [原始审计](2026-09-07-design-implementation-review.md)、[批准的重构方案](2026-09-07-architecture-refactoring-plan.md) 和 [实施规格](../../../.scratch/aaplugin-architecture-refactor/spec.md)。用户允许破坏性变更，并明确批准仅保留 HTTP 声明式 MCP、删除自建 stdio 与 Execution SDK。原始审计保留为历史证据，不能再作为当前缺陷列表。

## 1. 最终架构及实际改动

保留 Core / 六 Platform / 两 Extension、add-only Contributions、opaque Platform Components 和 Asset 签发边界。主要变化集中于结束时机、发布结果、公共路径机制和 MCP 产品范围；没有新增公共包、通用调度器或统一平台 Manifest schema。

### 1.1 MCP：仅保留 HTTP 数据声明

- 删除 MCP 的 stdio 类型、entry 发现、compile 选项、bundle/smoke、运行文件及其许可证交付分支；删除 `packages/extensions/mcp/src/build.ts`、协议 smoke 测试和 Playground 本地服务示例。
- 删除 Core `services/execution.ts`、Execution SDK 类型及各 Context 的 `execution` 注入。旧 stdio、旧 compile 选项以及 HTTP 中夹带的 stdio 字段明确失败，不静默降级。
- 保留现有 TS descriptor 的 URL、认证、headers 和 `{ env }` 引用。构建只验证声明并生成目标配置，不连接远程端点、不解析环境引用、不编译或运行 MCP 服务。不新增外部 `command/args` stdio。
- Hooks 和 Core Node Runtime 继续使用原共享 Compiler。Claude Code、Codex、Cursor、Antigravity、OpenCode 生成各自 HTTP 配置；Pi 仍走显式 unsupported 与 strict/relaxed 规则。

实现入口：[MCP discovery](../../../packages/extensions/mcp/src/discovery.ts)、[MCP 类型](../../../packages/extensions/mcp/src/types.ts)、[Contributors](../../../packages/extensions/mcp/src/contributors/index.ts)。

这项删除同时消除了原审计的子进程回收缺陷和 Codex stdio 环境映射缺陷。没有实现 POSIX 进程组或 Windows Job Object，也没有因此新增 Windows 编译限制。

### 1.2 生命周期：托管工作完成后关闭，关闭后发布

固定尾部顺序现在是：

```text
候选与兼容性验证 → 排空托管工作 → 逆序 close
→ 准备报告和 Watch 快照 → Core 事务 → Core housekeeping → 返回
```

[managed-work.ts](../../../packages/core/src/services/managed-work.ts) 提供小型回调作用域与 `joinAll`：一个并发任务失败仍等待同批兄弟任务；SDK 已发起操作全部结束后才返回 Core；回调结束即拒绝新的 SDK 工作。同步回调直接撤销授权，不额外开放一个微任务窗口。

[work-directories.ts](../../../packages/core/src/services/work-directories.ts) 在第一次 await 前缓存初始化 Promise，同 owner 首次并发编译共享目录初始化。没有用 recursive mkdir 隐藏身份竞争。

[build-environment.ts](../../../packages/core/src/lifecycle/build-environment.ts) 统一拥有 Project/Dev 的一次环境；[build-session.ts](../../../packages/core/src/lifecycle/build-session.ts) 在事务前完成 Session close、报告和 Watch 数据准备。已初始化 Session 逆序关闭，单个 close 失败仍继续其余 close，并阻止发布。Core Asset 存储保留到 stage 重验完成。

### 1.3 发布结果：区分产物事实、恢复要求与清理健康

`BuildReport` schemaVersion 保持 `1`，直接删除 `committed`，使用：

| publication | 含义 | 结果规则 |
| --- | --- | --- |
| `not-requested` | validate/inspect 或未请求提交 | success 由准备阶段决定 |
| `not-published` | 发布前失败或已恢复旧输出 | success 为 false |
| `published` | 完整候选已提交 | 清理故障为 warning，不撤销发布 |
| `recovery-required` | 回滚无法完成 | success 为 false，下轮持锁恢复 |

[transaction.ts](../../../packages/core/src/output/transaction.ts) 保留锁、恢复、stage 完整校验、backup、swap 和提交标记，删除 Integration 回调。提交标记成功发布后，草稿删除失败也只进入 housekeeping；不会误触发回滚。

[dev-session.ts](../../../packages/core/src/lifecycle/dev-session.ts) 用独立 `watch-health` 事件表达 watcher 故障。包括首次监听对齐失败和补偿构建失败，都保留已发布报告及实际产物。

### 1.4 路径与平台引用：统一机械规则，保留字段契约

[OutputPathRegistry](../../../packages/core/src/security/output-paths.ts) 用逐段前缀 Map 登记文件及隐含父目录，替换 Package registry、Distribution 和 materializer 的重复冲突扫描。拒绝父目录大小写/NFC 变体及文件/目录冲突，精确相同的父目录允许共享。物理 symlink、mode、hash 和树闭包检查仍保留。

[公共 SDK 路径查询](../../../packages/core/src/api/package-references.ts) 只提供安全引用、精确文件和目录查询。平台选择自己字段的语义；几行 `isRecord` / `report` 不为去重而扩大公开 API。

Cursor 使用本包声明的 picomatch 对实际 Asset 清单匹配，先检查完整路径安全，再筛选 `.md` / `SKILL.md` 合格组件；目录存在不能证明 glob 有匹配。Claude agents 继续要求逐个精确 `.md` 文件数组，skills 要求包含 Skill 的目录。共享反例语料用于 Claude/Cursor，不把字段预期强行统一。

### 1.5 诊断与契约验证

[diagnostics.ts](../../../packages/core/src/services/diagnostics.ts) 和 [report-safety.ts](../../../packages/core/src/security/report-safety.ts) 完成安全数据快照与全序补足。未知键只定位到安全父节点，覆盖 config、Frontmatter、requires、platforms、Hooks 和 MCP 等相关调用点；不让字段名通过 `message` 或 `fieldPath` 旁路进入报告。完整 canonical JSON 补足排序，保留数组自身语义顺序。

[Cursor validator](../../../packages/platforms/cursor/src/package/validator.ts) 用 Ajv、ajv-formats 执行固定官方 Draft 7 schema。所有 ref 本地解析，常规构建不联网。schema 字节与既有 fixture 一致，SHA-256 为 `a393b758901803fcf5cfe0d77bda8a83e987d32c3377dfce2d9edf445af884ed`；[上游来源](https://github.com/cursor/plugins/blob/main/schemas/plugin.schema.json) 跟随 main，更新时须重新核对内容摘要。

[Claude manifest validator](../../../packages/platforms/claude-code/src/package/validation/manifest.ts) 收窄为 AAPlugin 已实现和校验的字段集合；`dependencies`、`lspServers`、`outputStyles`、`experimental` 不再因白名单而接受任意形状。这是明确拒绝未实现字段，没有把它们扩展为本轮新作者能力。

## 2. 十条审计发现的处理结果

| 发现 | 处理 | 固定反例及验收入口 |
| --- | --- | --- |
| R1 Contributor 提前失败越过 close | 已修复：扇出排空、回调服务撤销 | `core/test/lifecycle/architecture-regression.test.ts`：失败任务 + 闸门阻塞 sibling，检查任务结束后才逆序 close |
| R2 Execution 超时无界 | 按批准范围删除 Execution 与本地 MCP | `test/test/api/sdk-api.types.ts`、SDK 边界测试；旧能力不再存在 |
| R3 Codex stdio env 丢失映射 | 删除 stdio，保留 HTTP 引用语义 | MCP discovery 拒绝测试、HTTP Contributor 与 packed consumer |
| R4 清理错误覆盖成功 | 已修复：publication 与 housekeeping 分离 | architecture regression 的 workRoot/提交标记清理注入；Dev fault tests |
| R5 fieldPath 泄漏 | 已修复已识别通道，补嵌套未知键 | architecture regression 的完整报告检查；report-safety；Hooks discovery |
| R6 父目录大小写/NFC 漏检 | 已修复：逐段路径索引 | `core/test/package/package-registry.test.ts`、`distribution-registry.test.ts` |
| R7 同 owner 首次编译 EEXIST | 已修复：共享初始化 Promise | `core/test/compiler/compiler-portable.test.ts` 并发 public compile jobs |
| R8 Cursor glob 只看前缀 | 已修复：实际匹配和路径安全 | Claude/Cursor 平台测试与 `test/test/fixtures/plugin-references.ts` |
| R9 诊断不是全序 | 已修复：规范化后完整 JSON tie-breaker | `core/test/security/report-safety.test.ts` 同 multiset 不同排列 |
| R10 schema 自测不完整 | 已修复：执行 Ajv + 独立负例 | Cursor 平台测试，含非法 keywords 元素和生产 validator 拒绝 |

原仓库开始时已暂存的 Claude agents、Codex hooks/MCP/manifest/skill policy 等修复纳入验收，但不算本轮新增发现或修复。

## 3. 破坏性 API 迁移

1. 主包、Platform 与 Extension 采用唯一现行 beta 契约；lifecycle / Contributor `apiVersion` 保持 `'1'`，不提供新旧并行实现。
2. `close` 删除 `committed` / `outcome`；接收冻结的 `{ reason: 'completed' | 'failed' | 'aborted', failure? }`。completed 只说明此前生产和验证完成，不预言发布成功。
3. 报告消费者从 `committed` 切换至四态 `publication`，schemaVersion 保持 `1`；Dev 消费者单独处理 `watch-health`。beta 修订之间不以标识不变承诺兼容。
4. 第三方 Integration 必须在回调内启动并完成所需工作；过期 Context 不可复用。已登记 SDK 工作的失败即使被调用方捕获，仍使该回调失败。
5. 删除 `ExecutionService`、`ExecutionResult` 和 `context.execution` 用法；本地 MCP 自行迁移为独立托管 HTTP 服务，并只在 AAPlugin 中声明端点。

原九包 major Changeset 已按用户决定删除，改用 [空 Changeset](../../../.changeset/http-declarations-beta.md) 记录本轮变更，不安排包版本升级。AGENTS、ADR-0001、中英文 system/glossary、用户文档、TypeDoc、Playground 和消费者已同步；未执行发布或打 Tag。CLI envelope schema `2`、事务记录 schema `2` 和锁文件 schema `3` 是保留的独立既有格式，不属于本轮 API 版本升级。

## 4. 验证方式与结果

所有主验收在 `/tmp/aaplugin-refactor-wj3z5rz5` 隔离副本执行，纳入原有工作树修改，显式 `TMPDIR=/tmp`；依赖 store/cache 和 Claude 验证配置定向临时目录。下面结果来自修复 tip `02b51f748e7596ad8927e1560ebb84d9a0167b80` 的重新构建；后续 beta 版本策略调整另做验证，不将该历史 SHA 作为后续改动的测试证据。

| 命令 | 结果与证明范围 |
| --- | --- |
| `pnpm run lint` | exit 0 |
| `pnpm run test` | pretest 完成全包 build；58 个文件、378 个测试通过，无 skipped |
| `pnpm run typecheck` | 全 workspace exit 0 |
| `pnpm run docs:check` | Docs build/verify、全包 build、Playground typecheck/verify 全部 exit 0 |
| `node scripts/verify-packed-consumer.mjs` | 九个 tarball 独立安装；六平台、HTTP MCP、Hooks/Runtime、两次确定性构建通过 |
| `pnpm run versions:check` | exit 0 |
| `git diff --check 6d0c939 HEAD` | exit 0；同步前另检查未提交文档 |

构建验证也执行 tsdown 的 publint / arethetypeswrong 包检查。MCP 验证变得很直接：校验 HTTP 声明和生成配置，不启动服务器；仓库完整验收仍覆盖 Hooks/Runtime 执行、事务和打包消费者，所以成本主要来自整个框架的真实边界。

运行日志及逐命令退出码保留在 `/tmp/aaplugin-retry-validation.json` 与 `/tmp/aaplugin-retry-*.log`。临时日志可被系统清理，本表记录独立于日志路径的最终结论。

Claude `plugin validate` 使用 **2.1.226**，Playground 验证通过。另有独立 dependencies 探针：对象被官方拒绝，数组通过；只证明该字段要求数组，不推导数组全部元素语义。Cursor 固定 schema 验证通过，但未执行宿主安装/发现验收。

## 5. Code review：双轴独立结论

### Standards

**剩余可行动发现 0：硬性规范违规 0，需处理的维护性判断 0。** 独立检查 `72256cd...02b51f7` 七个文件及 AGENTS 三处澄清；未知键修复、共享引用反例以及非 OS 沙箱/Secret/测试证据边界均符合批准方案。上一轮生命周期、同步撤权、发布后清理和提交标记问题也已关闭。本轮 Standards 为只读检查，不冒称独立跑过全仓验收。

### Spec

**剩余 Spec finding 0。** `02b51f7` 关闭最后一项 P1：nested requires/platforms 未知键泄漏。独立复跑原实际源码探针，两例均 `success:false, leaked:false`；Core/Hooks/Claude/Cursor 共 5 文件、66 项针对性测试通过。此前首次 Watch 对齐覆盖发布、提交标记草稿删除触发回滚等问题已关闭，未发现本次增量有未授权范围扩张。

两轴报告分开保留在 [最终 code review](../../../.scratch/aaplugin-architecture-refactor/code-review.md)，不合并排序；各自最严重未解决项均为无。

## 6. 保留的边界及有意不做的重构

- **尚无实证**：Cursor 安装后的组件发现、Codex marketplace 官方接受性。没有将 schema/golden/插件 validator 的通过写成这些能力已验收；不重复 Pi/OpenCode/Antigravity 的既有一手验证。
- **宿主范围**：本轮运行在 macOS，没有执行 Windows/Linux 行为矩阵。逻辑路径测试与跨物理根确定性测试不能替代所有宿主验收。
- **信任范围**：Integration 和 TS descriptor 是同进程受信任代码。删除 Execution SDK 不会禁止任意用户代码自行调用 Node API；Core 也不能终止一个永不返回的用户回调。
- **事务范围**：持续 I/O 故障可能使回滚失败，明确报告 recovery-required；多次 rename 不承诺外部读者始终无空窗。
- **Secret 范围**：显式 secret 只保留引用，框架诊断不注入物理路径或环境值；无法识别任意作者正文中的无特征密码。
- **保留的抽象**：opaque Component、Platform finalization、Asset 签发中心和 capabilities 均继续承担真实所有权或交付规则。没有仅因单实现、文件长或几行重复而拆出新框架。
- **验证过程偏差**：Standards reviewer 有一轮命令漏设 TMPDIR，短暂使用 macOS 系统临时目录；清理钩子完成后已用 `TMPDIR=/tmp` 重跑通过。本轮主验收全部显式限定 `/tmp`；未操作全局 CLI 配置。

## 7. 工作树与交付

原仓库 HEAD 为 `4edb015c4fc524689874d08b5908af0921ead1a7`；隔离副本以 `6d0c9392cab639b628070aadb014660a2632beb5` 捕获已有工作树作为审查基线。临时副本提交仅用于增量审查，不写入原仓库历史。

开始时已有 24 个暂存文件，`git diff --cached --binary` 的 SHA-256 为 `7dfaaaa987d2624731c7f0f4c5adb56afd716198a18a8d3d775f5d37592217c7`。同步前逐文件比对隔离基线，无额外冲突；交付以原仓库未暂存增量保留，原有暂存区 SHA-256 不变。同步后对全部变更文件做字节比对；未把隔离副本的 node_modules、dist、临时 Git 历史复制回原仓库。回退所需的原文件及同步清单保留在 `/tmp/aaplugin-reviewed-sync-backup`，结果记录在 `/tmp/aaplugin-sync-result.json`。

## 8. beta 版本策略后续验收

用户随后确认“所有版本都不用升级就可以支持破坏性变更”。本次只撤回生命周期/Contributor API 与 BuildReport schema 的编号升级，清理现行源码、测试和文档中的 Kernel/lifecycle 代际描述，并以空 Changeset 取代 major 升级计划；全部行为修复保持。历史方案与审查证据保留当时上下文，并在文首标明政策已更新。

在 `/tmp` 重新构建后：lint、58 个文件/378 个测试、typecheck、docs:check（含全包 build 和 Playground）、九包 packed consumer、versions:check 全部通过。更新到现行标识后重跑了完整测试，没有沿用旧 bundle 作为证据。Changesets status 退出 0，计划明确为 `releases: []`；九个包的 manifest 版本仍全部为 `1.0.0-beta.1`，事务和锁协议源码逐字节保持不变。

验证日志为 `/tmp/aaplugin-beta-policy-final-*.log`，退出码和发布预览分别见 `/tmp/aaplugin-beta-policy-validation.json`、`/tmp/aaplugin-beta-policy-release-plan.json`。这一轮修正独立保留为工作树增量，不改用户已有暂存区；提交时须连同这些修正一起暂存。
