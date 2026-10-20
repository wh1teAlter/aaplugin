# 内建 Node Runtime

Node Runtime 是 Core Framework Resource，不需要安装 Extension 或调用额外 factory。启用后，Core 负责发现、编译、模块图 Watch、许可证和跨平台 Asset 交付。

## 约定入口

`src/runtime/` 的一级可执行 TypeScript/JavaScript 文件会自动成为入口，文件名去除扩展名后就是小写 kebab-case ID。嵌套文件只作为依赖：

```text
src/runtime/
├── cli.ts                  # entry id: cli
└── internal/client.ts      # dependency only
```

自动入口默认是 `executable`，生成 `runtime/cli/main.mjs`，mode 为 `0755`。

## 显式入口

当入口 ID、文件位置或 kind 需要明确控制时，在配置中声明 `runtime.entries`。该字段会完整替换自动发现：

```ts
export default defineConfig({
  // ...metadata and platforms
  runtime: {
    target: 'node20',
    entries: {
      cli: { entry: 'cli.ts', kind: 'executable' },
      library: { entry: 'modules/library.ts', kind: 'module' },
    },
    compile: {
      treeshake: true,
    },
  },
});
```

入口路径相对于 `<srcDir>/runtime`，不能使用绝对路径或 `..`。`module` 的 mode 为 `0644`。`runtime: false` 显式关闭该资源；目录存在内容但关闭时会失败，避免静默遗漏。

## 构建与交付

Core 使用 `portable-node` profile 把每个入口编译为自包含 Node 20 ESM。npm 依赖默认进入 Bundle，只有 `node:` 内置模块保持 external。未解析 import、原生扩展、隐式运行时依赖、作者源码 symlink 与特殊文件都会失败。

包含第三方 package 时，会在相邻路径生成稳定排序的 `THIRD_PARTY_LICENSES.txt`；无法确认许可证信息时失败，无第三方依赖时不生成空文件。相同输入产生相同 Bundle 字节，报告只记录工程相对 origin。

六个官方 Platform 都支持 Runtime，并继承同一份 Core Asset 字节。Claude Code、Codex、Cursor、Antigravity CLI 的 Plugin 和 Pi package 使用 `runtime/<id>/main.mjs`；OpenCode workspace 使用 `.opencode/runtime/<id>/main.mjs`。空目录或没有有效入口时不产生 Asset 和兼容性噪声。

## Skill 调用与校验

官方交付中，`skills/` 与 `runtime/` 共享父目录。因此从加载的 `SKILL.md` 所在目录出发，`../../runtime/<id>/main.mjs` 指向对应入口；由 Command/Agent 转换的 Skill 也遵守此关系。先根据宿主提供的 Skill 来源位置得到绝对 Runtime 路径，再调用 `node "<绝对路径>"`，并保持 cwd 为业务仓库。Hooks/MCP 配置变量不等于普通 agent shell 的环境变量。

`validate` 和 `build` 使用同一候选校验，检查必需 Runtime、原始编译引用与 owner、0755/0644 权限、相邻许可证，以及 Platform 实际发现的 Skill 引用。Runtime 报 `native` 不会消除其他 Component 或 Extension 的 degraded/unsupported。

Node 由使用者环境提供，框架不下载或打包解释器。`node20` 是编译目标，产品可要求更高 Node 版本；作者工程的 `engines` 不会自动成为所有平台的安装约束。每个平台的安装根、Git ref 支持和定位方式见对应 Platform 文档及 package README。

第三方 Platform 可以声明不同的安全目录并定义自己的引用语义，参见 [Platform 开发](../ecosystem/platform-authoring.md)。框架测试、Node 子进程执行与真实宿主安装/发现分别记录，不能互相代替。
