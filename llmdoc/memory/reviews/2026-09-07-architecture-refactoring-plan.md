# AAPlugin 架构与实现重构方案（2026-09-07）

> 后续决策：用户确认当前 beta 允许直接进行破坏性变更，不提升包版本、lifecycle API 或 BuildReport schema；原方案中的版本升级建议已撤销。以下分析保留形成时的上下文，最终政策以 AGENTS、ADR-0001 和实施记录为准。


> 2026-09-07：用户已批准 HTTP-only MCP 并删除 Execution SDK；原进程治理建议已由能力删除取代。最终实现与验证记录见同目录实施文档。
状态：**已按批准范围实施；本文保留方案形成时的分析与迁移理由。** 实際行为与验证范围以 [实施记录](2026-09-07-architecture-refactoring-implementation.md) 及已更新的 ADR/AGENTS 为准。 用户允许破坏性变更；本方案以架构正确性、实现清晰和可验证性优先，不承担保留旧 API 的兼容成本。

依据：[整体设计与实现审计](2026-09-07-design-implementation-review.md)。下文 R1–R10 对应审计编号；事实、复现范围和置信度以该报告为准。本轮补读了生命周期、事务、报告、Dev、MCP 和 Cursor 实现，没有重新执行测试或目标产品安装。

## 1. 推荐决策

**保留 Core / Platform / Extension 的总体分工，重构生命周期收尾与发布边界，收敛路径和诊断的公共机制，用独立目标契约约束平台输出。** 不重写构建框架，不把六个平台合并成一个配置驱动的大转换器。

最大的架构变更是：所有会否决产物的 Integration 工作，包括 close，都在发布前结束；事务中不再执行 Integration 回调。Core 独占发布与恢复，最终发布事实只由 Core 返回。

| 决策 | 推荐做法 | 原因与代价 |
| --- | --- | --- |
| 生命周期 | close 前排空任务，close 移到事务之前，删除 afterSwap 业务回调 | 破坏 close 上下文契约，但移除“已经提交的 close 又能否决提交”的循环语义 |
| 并发 | 小型任务收尾机制和阶段作用域 | 修复任务逃逸；不引入可配置调度框架 |
| 输出事务 | 保留锁、恢复日志、backup、整组替换和 subset 保留机制 | 这些复杂度对应真实并发与崩溃恢复，删掉会退化保证 |
| 路径 | 一个内部路径索引；SDK 提供少量只读查询 | 消除三套冲突算法和模糊的 referenceExists；不增加公共包 |
| 平台验证 | 形态校验采用权威契约，语义校验仍归平台 | 避免五份手写通用规则，又不统一不同平台的真实语义 |
| MCP env | 保留语义映射；不能保真的平台明确 unsupported | 不为了变量重命名引入新的运行时桥接系统 |
| 抽象与大文件 | 保留已承担不变量的抽象，按职责提取纯逻辑 | 行数、单实现、官方零调用都不足以单独成为删除理由 |

## 2. 生命周期：先结束构建，再发布产物

### 2.1 新的固定顺序

```text
config → setup → discovery → canonical → validation → compile
→ base → unordered contributions → merge → finalize
→ primary candidate validation → distributions → compatibility
→ drain managed tasks → reverse close → prepare report/watch snapshots
→ managed transaction → Core housekeeping → return result
```

事务内部继续采用：

```text
lock → recovery → stage → validate complete stage
→ transaction record → backup → swap → committed marker
→ reclaim backup/markers → release lock
```

这里的“发布完成”以事务提交标记成功写入为界；swap 本身仍处于恢复协议中。保持现有崩溃恢复范围，不把两次 rename 包装成“外部读取者始终无空窗”或未经验证的断电持久性保证。

**不新建公共 prepare API，也不新增一份持久化中间产物。** 内部准备结果包含已验证的 Package Units、报告数据和 Watch 快照；Core 的 Asset 存储保留到 stage 完成。源码或文件型 Asset 在准备后改变时，stage 仍须重验 hash、mode、路径与树闭包，失败则不移动旧输出。

### 2.2 删除 close 的最终发布承诺

当前 [IntegrationCloseContext](../../../packages/core/src/contracts/integrations.ts#L192) 的 committed 字段删除。上下文只表达“为什么开始关闭”：

```ts
interface IntegrationCloseContext {
  reason: 'completed' | 'failed' | 'aborted'
  failure?: SafeFailureSummary
}
```

completed 表示此前的生产与校验正常结束，不表示 close 或发布已成功。这个状态在开始 close 前冻结，close 不接收后来其他 close 的异常，也不预言事务是否成功。初始化成功的 Session 仍逆序、恰好关闭一次；一个 close 失败仍继续关闭其余 Session，并阻止进入事务。

不补一个对称的 afterCommit Integration hook。集成需要了解最终结果时，由调用方观察 Project 返回值或 Dev 事件；不让结果通知重新进入发布成败判定。

### 2.3 一个协调器拥有一次环境

收敛 [Project.run](../../../packages/core/src/project/project.ts#L178)、[BuildSession](../../../packages/core/src/lifecycle/build-session.ts#L99) 和 [Dev.runRound](../../../packages/core/src/lifecycle/dev-session.ts#L344) 的环境所有权。统一内部执行入口创建环境、加载配置、运行阶段、关闭集成、准备报告、发布、清理并返回；Project 和 Dev 负责参数及事件，不各自补一层可能覆盖结果的 finally。删除 optional environment / ownEnvironment 这类双重所有权分支。

调用参数的程序员错误可以在启动前抛出；已经进入构建的配置、编译、校验和 I/O 失败统一形成稳定报告。失败报告不再为了读取 compiler version 而额外创建环境。

[report-builder](../../../packages/core/src/package/report-builder.ts#L90) 拆成“提交前投影并校验报告数据”和“根据事务结果装配最终报告”。Asset provenance、compiler version、Watch snapshot 等可能访问服务或失败的工作都在提交前完成；提交后只装配已验证数据及 Core 产生的固定诊断。不要把风险转移成提交后又一次可失败的 Asset 查询。

### 2.4 发布状态不能被清理或 Watch 错误改写

建议在下一版报告中用 publication 替换 committed boolean：

| publication | 含义 | success |
| --- | --- | --- |
| not-requested | validate/inspect 或显式不提交 | 由准备阶段决定 |
| not-published | 请求提交但失败，且旧输出未改变或已恢复 | false |
| published | 完整新输出已提交 | true；清理问题为 warning |
| recovery-required | 回滚无法完成，磁盘状态不能确认为旧版或新版 | false，要求先恢复 |

最后一项是对已有 rollback 失败路径的诚实表达，不承诺在磁盘持续故障时仍能恢复旧输出。报告版本以当前代码的 schemaVersion: 1 为迁移起点；部分旧文档写 schema-v3，应在实施时校正。

[disposeKernelBuildEnvironment](../../../packages/core/src/lifecycle/build-environment.ts#L63) 分开处理授权撤销与临时目录回收。Integration 服务授权在结束阶段后撤销；Core 内部读取 Asset 的存活期独立保留。临时目录删除失败产生固定、脱敏的 housekeeping warning，不覆盖业务错误，不把 published 改成失败。失败情况下仍回收可安全回收的临时文件；恢复所需的 backup/marker 必须保留。

补充静态核对：[Dev watcher reconciliation](../../../packages/core/src/lifecycle/dev-session.ts#L395) 当前也可能在构建返回后用 isolatedFailureReport 替换结果。重构时把 Watch 健康状态作为 Dev 会话事件处理，保留本轮真实 publication 和 last published report；保留已有“先增加监听，再移除旧监听”的恢复策略。这是同一结果边界的治理范围，本轮没有新增运行实验。

**验收：** close 失败时从未 swap；workRoot 删除失败时 API 仍返回 published；回滚失败明确 recovery-required；Watch 对齐失败不会伪装成未发布；Project、直接内部调用及 Dev 使用同一套结果规则。

## 3. 并发与执行：结束必须意味着托管任务已结束

### 3.1 阶段 join，而非提前返回

针对 [Contributor 收集](../../../packages/core/src/resources/extensions.ts#L369)，以及 discovery、compile、平台流水线等扇出点，统一一个小型 settleAll 辅助函数：所有任务 settled 后，再按稳定身份聚合结果与错误。可以尽早发出协作取消信号，但必须继续等待收尾。

Core 发起的 Compiler、Module 等异步操作登记到当前调用/Session 的任务集合。阶段调用完成后停止接收该调用的新工作，等待已经登记的工作结束；随后撤销其 SDK 服务闭包。DiagnosticService 使用相同阶段授权，避免旧 Context 在报告完成后继续写入。close 只释放集成私有资源，不再启动编译或贡献产物。

实现限于一个任务集合、关闭状态和统一调用包装；不要引入任务图引擎、优先级、持久化队列或第三方 scheduler。任意受信任 JS 自建的后台任务无法被 Core 全部追踪，必须由 Integration 自行 await/close；同进程 API 不能承诺终止永不返回的用户回调。

### 3.2 owner workDir 初始化只做一次

[WorkDirectoryRegistry.directory](../../../packages/core/src/services/work-directories.ts#L52) 在第一个 await 前登记 Promise，而不是完成 mkdir 后登记 handle。并发调用共享同一初始化与授权身份；失败时仅移除当前那一个初始化 Promise，处理已创建但未完成签发的目录，并允许下一次明确重试。等待结束后复核作用域仍有效。

只把 mkdir 改成 recursive 会掩盖竞态，不是本方案。

### 3.3 删除构建期进程执行能力

用户已确认仅保留 HTTP 声明式 MCP。删除自建 stdio 的打包、协议 smoke、运行文件交付和 Core Execution SDK；无需引入进程组、Job Object 或 Windows 特例。共享 portable-node Compiler 仍服务 Hooks 与 Node Runtime。

**验收：** R1 的 fast failure + blocked sibling 必须先完成 sibling 再 close；关闭后旧服务拒绝工作；同 owner 不同 job 的首次并发均成功；旧 stdio 与 compile 选项明确拒绝，HTTP 交付无 MCP compile provenance。

## 4. 路径与引用：共享机制，保留平台规则

### 4.1 Core 只有一个输出路径索引

新增私有 PathIndex，替换 [registry.reservePath](../../../packages/core/src/package/registry.ts#L87)、[distributions](../../../packages/core/src/package/distributions.ts#L33) 和 [candidate-materializer](../../../packages/core/src/package/candidate-materializer.ts#L60) 的独立全路径扫描。

采用逐段 Map/trie：节点记录原始拼写、NFC 后小写比较键和 file/directory 身份。插入文件时同时登记全部父目录；完全重复文件、目录拼写变体和 file/directory 冲突都拒绝。多文件共享同一精确目录合法。保持现有比较政策，不静默改写用户输出路径，不扩展成宣称模拟所有文件系统的 Unicode 引擎。

插入成本从每个文件扫描全部既有路径，收敛到遍历路径段。三个调用点只配置各自错误上下文；物理 symlink、hash、mode 与树闭包仍由物化层检查，不能因逻辑索引正确就省掉 I/O 边界复核。

集合在登记前按稳定路径/owner 排序，冲突对也按稳定顺序报告；不要把异步完成顺序直接变成首次碰撞对象。索引改成 trie 本身并不会自动解决诊断确定性。

### 4.2 SDK 查询的语义必须显式

公开面只需要无 I/O 的 package-relative 路径校验和只读 Asset 索引，概念上提供 hasFile(path)、hasDirectory(path)。内部冲突登记器不公开。./ 前缀、允许文件还是目录、文件后缀、SKILL.md 约定和必需的非空组件集由平台决定。

| 平台规则 | 处理方式 |
| --- | --- |
| Claude Code agents | 精确 .md 文件数组；不退回目录前缀查询 |
| Claude Code skills | 按其目录契约判断；不能因为存在 SKILL.md 文件就接受该文件引用 |
| Codex 普通引用 | 逐字段选择 file/directory；不批量套“精确文件”规则 |
| Cursor components | glob/路径形态由 Cursor 定义，实际匹配后再检查组件资格和非空集合 |
| OpenCode executable / Pi gallery | 保留精确 Asset 与执行 mode 等平台条件 |
| Antigravity | 没有同构引用字段，不强行接入 |

**glob 暂留 Cursor 包内。** 当前没有第二个已经证明语法一致的消费者，不为它设计通用可配置 glob SDK。使用 picomatch 等成熟纯匹配器，对已知 Asset 清单匹配，不扫描物理文件系统；仓库已有其传递依赖，正式使用时仍须声明直接依赖。完整模式先做路径安全检查，通配符之后的 .. 也必须拒绝。只接受 AAPlugin 明确支持、目标契约有证据的模式子集，不把匹配器的所有高级语法自动暴露为平台能力。

Cursor 当前固定 glob 可以保留：官方 schema 已说明 glob/path；为了去掉本地匹配器而改用未经运行验证的默认发现，同样会制造风险。

不单为 isRecord/report 几行函数新增公共 API；不建立共享 Manifest、Hooks 或 MCP validator。公共 SDK 导出仍走 @aaplugin/kit/sdk，官方包不穿透私有 Core；不新增第十个公共 package。

**验收：** A/x 与 a/y、NFC/NFD 父目录冲突均拒绝；插入顺序不改变接受/拒绝及冲突诊断；目录不能冒充文件；只有 README.txt 时 *.md 不命中；glob 后置 .. 拒绝；跨平台反例共用语料，期望值按字段契约分别声明。

## 5. 诊断：一个入口完成安全快照与全序

收敛 [DiagnosticRegistry](../../../packages/core/src/services/diagnostics.ts#L31) 的输入正规化，不让调用点自己决定漏掉哪个字段。

1. message/hint 使用固定模板及已验证的标识信息，不插入原始 Error、环境值或未知作者键。保留现有自由文本 API 的实用性，不为此新建诊断 DSL 或全局文案注册表。
2. fieldPath 中的已知 schema 字段和经过校验的动态 ID 可以保留；未知字段只定位到安全父节点，必要时结合源码 line/column。不要把脱敏后的字符串伪装成可精确寻址的字段名。通用入口遇到可疑字符串段时截断到安全前缀。
3. location、related、component、owner 等所有最终可序列化字段都经过明确的数据边界；对托管物理路径和结构化 secret 通道做全报告泄漏检查。任意正文中一个无特征字符串是否是密码，框架无法推断。
4. 保留易读主排序键，再以正规化诊断的完整 canonical JSON 为 tie-breaker。比较覆盖全部可观察字段；不重排 fieldPath 等自身有语义顺序的数组，也不依赖 locale。
5. 阶段 DiagnosticService 可撤销；最终报告是快照，晚到调用不再静默写入一个无人观察的集合。

**验收：** R5 的未知配置键不会出现在整个序列化报告中；同一诊断 multiset 的所有排列生成相同字节；业务首错摘要不因并发完成顺序或后续 close 失败变化。

## 6. 平台与 Extension：契约保真优先于生成成功

### 6.1 HTTP-only MCP（用户已确认的范围变更）

移除自建 stdio、MCP compile 选项、入口发现、协议 smoke 和所有本地交付分支；不新增外部 command/args stdio。Core Execution 实现、SDK 类型和 Context 接线同时删除。原 R2 进程治理与 R3 Codex stdio env 修复以删除对应能力解决，Windows 执行取舍消除。

HTTP 声明继续使用 TS 数据导出；生成 URL、认证、Header 和环境变量引用，不连接服务、不读取 Secret。Hooks 和 Core Node Runtime 保留共享 Compiler。旧 stdio/compile 配置明确失败，官方例子、支持矩阵、AGENTS 和消费者同步迁移。

### 6.2 平台 validator 的三层职责

| 层 | 负责内容 | 不负责内容 |
| --- | --- | --- |
| Core | Asset 身份、路径、mode、文件树闭包、稳定数据 | 平台字段白名单和运行语义 |
| Platform shape validation | 官方 schema 或有一手依据的字段类型/组合约束 | 用目录存在证明组件可加载 |
| Platform semantic validation | 精确引用、组件发现、协议及必要关联 | 重新实现一份通用 JSON Schema 引擎 |

Cursor 使用真实 JSON Schema validator 执行仓库固定的官方 schema，替换手写白名单和不完整 shape checks；独立保留 AAPlugin 更严格的生成政策及引用/内容规则。可用 Ajv draft-07 支持，首次直接集成到 Cursor 包；除非发布体积实测有需要，不额外引入 standalone validator 代码生成流水线。若使用 schema formats，明确启用相应校验，不忽略未知 format/$ref。

官方 schema 必须记录来源版本或 commit、hash 和获取方式；常规构建/测试离线使用固定内容，不每次追踪 main。对外部 validator 也记录版本与证明范围。

Claude Code 的已允许但未校验字段，按“已生成/公开可配置”优先补形态验证；暂未支持的官方字段明确属于 AAPlugin 支持子集，不列入白名单后放任任意值。dependencies 的数组要求进入待权威工具复核语料。Codex marketplace 单列为待验证交付面，不能用 validate_plugin.py 的通过替代它的接受性证据。Pi/OpenCode/Antigravity 保留用户已有证据，不重复安装核验。

### 6.3 重新定义测试各自证明什么

- golden 只证明字节、布局和预期的稳定变化；不承担独立正确性证据。
- schema/权威 validator 证明指定版本的形态接受性；加入每次只改坏一个字段的负例。schema 身份 hash 和执行全部规则必须同时存在。
- 语义 fixture 验证使用方实际观察到什么：MCP server 读取的变量名、请求协议、组件真正命中的文件集合。共享 fixture 表达作者意图，各平台期望由契约独立给出，不能从 converter helper 反向生成。
- 事务、并发和 Watch 保留真实失败注入；公共 API 与 Dev 路径必须覆盖，不能只有底层 registry 单测。
- 必需的本地 schema/语义测试无条件运行。依赖外部工具的契约 job 单独列出环境要求；缺失显示“未验证”并阻止相应发布资格，不把 skip 汇总成全平台通过。

Schema acceptance 不等于目标安装/发现已验收。Cursor glob 支持已有文档/schema 证据，具体运行匹配仍保留这一证据等级，直到获得产品实测。

## 7. 哪些抽象保留，哪些复杂度删除

| 当前设计 | 结论 |
| --- | --- |
| Core 签发 Asset、WeakMap 身份、owner/session 隔离、深冻 JSON | 保留；这些是可执行边界，不能用 TS readonly 替代 |
| 无序 add-only Contributor、精确空字段、稳定合并 | 保留；Hooks/MCP 已有真实消费者，顺序覆盖会降低可解释性 |
| PlatformContributor | 保留；平台特定贡献恰好解决 Extension 横向功能与平台输出所有权的分工 |
| opaque Platform Component | 保留最小通道，不继续扩展。它让 Extension 声明原生内容而由 Platform 决定渲染与 manifest；删除会迫使 Extension 越过所有权边界，或直接取消这类能力。当前官方使用少不足以证明替代方案更简单 |
| finalizationPoints/provenance | 不与本轮修复捆绑删除；若放开 Platform 任意改写 Document，还需要另一套保护已合并 Extension 字段的机制，复杂度未必更低 |
| deliveryType/capabilities | 保留；目前未发现六平台被强行塞入错误模型的证据 |
| afterSwap 业务回调、close.committed、环境双重所有权 | 删除，替换为第 2 节的一次准备与发布 |
| 三份路径冲突算法、模糊 referenceExists、伪完整 schema helper | 删除并迁移到明确的新机制 |
| 大文件与单实现接口 | 不按行数拆类；只按改变原因提取纯逻辑，且不新建 interface/factory 只为包住单一函数 |

具体文件收敛：Package registry 留 owner-bound snapshot 与合并协调，把路径索引独立；Compiler 的 profile/options 纯校验可以与 Rolldown 执行及收尾分开；AssetRegistry 保持唯一授权签发中心，可提取纯 provenance 投影，不能拆成多个各自发权的 registry。先完成正确性修复，再决定剩余提取是否确实减少认知负担。

不新增跨轮 cache、Extension 依赖排序、全局平台注册中心、通用插件沙箱、共享平台大 schema。它们都不是这些反例所需要的解决方案。

## 8. 规范与 API 迁移

AGENTS.md、ADR-0001 及 system/glossary 中英文对照已按本表更新；下表保留批准的规范迁移意图。

| 条目 | 应采用的新表述 |
| --- | --- |
| [固定生命周期](../../../AGENTS.md#L44) | close 在发布前，扇出任务 join 后才可进入后续阶段；事务内没有 Integration 回调 |
| [Asset 权限](../../../AGENTS.md#L98) | Core 托管 API 不授予 dist/workDir 写权限；同进程受信任 JS 不属于 OS 沙箱。candidate.root 是受控校验接口的明确例外，不是 dist 授权 |
| [失败保留旧输出](../../../AGENTS.md#L106) | 发布前及可回滚窗口的失败不提交新产物；恢复本身失败必须明确报告并阻止继续发布；提交后 housekeeping 不否定发布事实 |
| [稳定输出与 Secret](../../../AGENTS.md#L107) | 框架不注入时间、机器路径或环境值；显式 secret 通道只保留引用。作者正文与公开 literal 是输入，不能宣称自动识别其中一切秘密 |
| [测试要求](../../../AGENTS.md#L109) | golden、官方形态契约、运行语义和故障注入各有证明范围；所宣称的强不变量必须有反例测试 |

破坏性变更统一发布：提升 lifecycle API version；调整 close Context；报告 schema 升级并替换 committed；SDK 旧阶段服务使用会报错；自建 stdio 和 Execution SDK 删除。同步六平台、两扩展、CLI、Dev consumer、TypeDoc、playground 和 packed consumer 测试，不留 v1/v2 双分支适配层。

## 9. 执行顺序与完成标准

| 批次 | 工作与对应发现 | 完成门槛 | 相对成本 |
| --- | --- | --- | --- |
| 0 | 把十条审计反例转成持久测试；记录旧行为及边界 | 测试先能在当前代码暴露相应问题；已有修正不回退 | 中 |
| 1 | 阶段 join、任务登记、workDir 单次初始化（R1/R7） | 所有 SDK 托管任务结束后才 close；并发身份一致 | 中 |
| 2 | HTTP-only MCP 与 Execution 删除（R2/R3） | 旧能力明确拒绝，HTTP、Hooks 和 Runtime 继续通过 | 中，主要成本为消费者迁移 |
| 3 | 提交前 close、环境单一所有权、报告准备和 Dev 结果语义（R4，依赖 1/2） | 公共 API 故障矩阵和已有事务恢复测试全部通过 | 高，主要成本在状态迁移和测试 |
| 4 | PathIndex、诊断正规化与全序（R5/R6/R9） | 平台无关路径反例、排列测试、全报告泄漏测试通过 | 中 |
| 5 | HTTP 环境引用、Cursor 引用、真实 schema 和目标契约负例（R8/R10，引用部分依赖 4） | strict/relaxed 产物与报告一致；目标接受性证据明确 | 中 |
| 6 | 删除旧实现/旧 API，迁移文档和发行 consumer | 全仓质量门槛及独立 tarball consumer 通过，无双轨实现 | 中 |

批次 4 的纯逻辑及批次 5 的 MCP 部分可以独立推进，不必等待生命周期重构。分批是为了让每次改动可审查、可验证，不以兼容性为理由保留长期过渡层。成本是相对评估，不是未经实施验证的人天承诺。

最终门槛：

1. 保留能力的发现各有固定反例，被删除能力有迁移拒绝测试；故障断言同时检查结果、输出字节和托管任务是否真的结束。
2. 新旧完整输出测试覆盖：首次发布、已有输出、多目标其中一个失败、subset 未选平台保留、每个事务切点失败与下一轮恢复。
3. 相同输入在不同任务完成顺序及受支持宿主上的产物/稳定报告一致；逻辑路径反例不依赖宿主文件系统恰好能创建大小写冲突目录。
4. Schema 负例与真实消费者语义测试通过；目标产品没有验收的表面继续标明未验证。
5. lint、typecheck、test、build、docs:check 和独立 tarball consumer 完成；依赖只经合法公开包边界，打包后无私有 Core 穿透。

执行验证时建立 /tmp 下的隔离副本，纳入原工作树已有暂存修改；构建、安装依赖、缓存和权威工具的测试配置都定向 /tmp，不触碰全局配置。保留原暂存区及审计文档。完成这些门槛之前，不把该提案标记为已实现架构。
