# ADR-0005：Platform 声明 Runtime 交付位置

状态：已接受

作者维护一份 Runtime 源码，Platform 拥有不同形态的交付单元。Core 对每个入口编译一次，按 Platform 声明的安全相对目录交付同一主文件与许可证 Asset。既有 capability 的 root 表示交付单元根，也适用于 workspace 与 package。OpenCode 把 Runtime 放到配置目录内，使 Skill 保留约定的同级相对查找关系。

Finalization 不能搬移继承 Asset，否则会削弱所有权与 add-only 合并保证。在贡献前声明布局即可提供所需差异，无需 Core 平台名称分支、第二编译器或产物后处理。Core 检查 Runtime 引用 identity、owner 和 mode；各 Platform 拥有 Skill discovery，并按需要使用共享的标准引用校验。

这不要求所有平台生成相同内容。Platform 与 Extension Contributor 可以从一份作者内容渲染宿主专属格式和调用说明。私有角色文档仍是 Extension Asset，不自动变成原生 Agent 或公共 Skill。重复构建确定性与真实宿主行为是分别验收的结论。
