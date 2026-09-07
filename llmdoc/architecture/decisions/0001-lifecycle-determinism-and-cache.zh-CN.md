# ADR-0001：Session 收尾、发布事实与确定性

- Status: Accepted
- Date: 2026-08-08
- Updated: 2026-09-07
- Applies to: lifecycle API / BuildReport

## 背景

原 afterSwap close 使 Integration 行为进入事务回滚窗口；临时目录清理还可能在成功发布后覆盖报告。Contributor 的 Promise.all 提前拒绝使兄弟任务越过 Session 收尾。用户同意以破坏性变更修复边界，并将 MCP 收敛为 HTTP 声明式。

## 决定

1. 每个 Integration 回调拥有可撤销的 SDK 服务；回调结束停止接收新工作，所有已启动工作排空后返回 Core。并发扇出全部 settle 后按输入槽位汇总失败；任意同进程 JS 不是可终止沙箱。
2. 全部 Session 在发布前按初始化逆序恰好关闭一次。close reason 为 completed/failed/aborted，可附安全失败摘要；一个 close 失败不阻止其他 close，失败阻止发布。没有 afterCommit 回调。
3. 同一环境协调器覆盖 Project/Dev 的配置加载、构建与回收；报告和 Watch 快照在事务前准备，Core Asset 存储保留至 stage 重验结束。
4. publication 表达 not-requested、not-published、published、recovery-required。已发布后的 housekeeping 失败为 warning；Dev watch-health 独立表达监听健康，不改写发布事实。
5. MCP 仅支持 HTTP 数据声明，不编译或启动服务、不连接端点、不解析 Secret 引用。移除本地 stdio 和 Execution SDK；Hooks 与 Runtime 继续使用 Core Compiler。
6. 诊断先复制安全数据，未知键仅定位安全父节点，完整 canonical JSON 补足排序。不会为脱敏读取环境变量；不承诺识别无特征正文中的任意密码。
7. Dev 每轮完整构建，无跨轮产物缓存。未来缓存仍需版本化指纹、可重放状态/副作用、完整依赖发现与恢复及 clean-build 等价测试。
8. beta 期间直接修改唯一现行契约，不因破坏性变更提升 package、lifecycle API 或 BuildReport schema 版本。生命周期/Contributor API 与报告 schema 保持 `1`，不维护旧接口适配；CLI envelope 和事务/锁文件保留各自既有数据格式版本。

## 代价与边界

第三方 Integration 与报告消费方须跟随当前 beta 契约调整；API/schema 标识不变不代表跨 beta 修订兼容。保留主要 Core/Platform/Extension 模型，不新增通用调度框架。持续磁盘故障可能阻止回滚，此时明确要求恢复；多次 rename 不承诺对外部读者无读取空窗。

## 依据

- packages/core/src/services/managed-work.ts
- packages/core/src/lifecycle/build-environment.ts
- packages/core/src/lifecycle/build-session.ts
- packages/core/src/output/transaction.ts
- packages/core/test/lifecycle/architecture-regression.test.ts
