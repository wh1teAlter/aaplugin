# Lifecycle 契约

Core 是唯一阶段调度者，CLI、`runProject()`、`Project.run()` 与 `Project.dev()` 都只调用这条 Core 路径：

```text
config load/resolve
→ Platform/Extension Session setup
→ canonical/Public/Runtime/Extension discovery
→ CanonicalProject assembly
→ Component/Extension validation
→ Extension/Core Runtime compilation
→ Platform.createPackage
→ Framework/Extension Contributor collection
→ Core add-only merge
→ Platform.finalizePackage
→ primary candidate materialize/validate
→ Distribution create/validate
→ compatibility/metadata finalization
→ aggregate materialization validation
→ drain managed SDK operations
→ reverse Session close
→ prepare report/watch snapshot
→ managed transaction
```

## 隔离与顺序

- Platform/Extension 按配置顺序 setup；已经初始化的 Session 始终按逆序恰好关闭一次。
- 各 Extension 的 discover/validate/build state 被复制、冻结并按 owner 隔离，不能跨 Extension 读取。
- 所有 Contributor 读取同一份 Platform base Package，可以并发执行；Contribution 集中合并且不以配置顺序决定结果。
- 一个 Platform 的 Package pipeline 失败不抑制其他独立 Platform；工程级错误才阻止全部 Package 消费。
- `close()` 在发布前执行，只收到冻结的 reason（completed/failed/aborted）和首个脱敏失败摘要。SDK 服务在各自回调结束后停止接收新工作，Core 等待全部已启动操作结束。

## Context 与 capability

Context 只公开当前阶段需要的只读数据和 owner-scoped capability。SourceRef、AssetRef、workDir、Package candidate 都依赖当前 Session 对象身份，不能伪造、跨 owner 使用或保存到后续 Session。

生命周期 API version 为 `2`。版本不匹配在 setup/Contributor 规划阶段失败，不提供 shape fallback 或旧 API 兼容层。

## 发布事实

BuildReport schemaVersion 保持为 1，publication 替换 committed：not-requested（未请求发布）、not-published（发布前失败或已回滚）、published（已发布）、recovery-required（恢复失败，需要下次持锁恢复）。发布后的临时资源或备份回收失败只追加固定 warning。

当前仍处于 beta：只有一套生命周期与报告实现，允许直接修改契约，不按破坏性变更提升 API/schema 版本或提供旧接口适配。`apiVersion`、Contributor 的 `platformApiVersion` 和 BuildReport 的 `schemaVersion` 均保持 `1`。CLI init/错误输出 envelope 的 schema `2`、事务记录 schema `2`、锁文件 schema `3` 是各自既有的数据格式标识，不代表另一套框架实现，也不随本轮调整。

Dev 的 watch-health 事件独立报告 ready/failed；Watcher 故障不覆盖已发布报告。订阅时同步重放最新 watch-health，初始化状态使用 sequence 0。没有 Execution SDK，本地 MCP 服务不再属于框架构建能力。
