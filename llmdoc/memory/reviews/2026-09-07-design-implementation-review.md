# AAPlugin 整体设计与实现审计（2026-09-07）

审计对象为 Core、六个 Platform、Hooks/MCP 两个 Extension 及相关测试，对照完整 [AGENTS.md](../../../AGENTS.md) 双向检查实现约束与规范成本。本文记录审计时点的结论，供重构决策使用；建议尚未成为已接受的架构决策，所列问题未在本次审计中修复。

- **代码基线**：`4edb015c4fc524689874d08b5908af0921ead1a7`，加审计开始前已有的 24 项暂存修改；不是仅对 HEAD 的审计。
- **暂存差异指纹**：`git diff --cached --binary` 的 SHA-256 为 `7dfaaaa987d2624731c7f0f4c5adb56afd716198a18a8d3d775f5d37592217c7`。
- **已纳入的修正**：工作树中的 Claude Code agents 引用修正、Codex hooks/MCP/manifest/skill policy 等修正，不再作为未修问题重复报告。
- **取证口径**：位置及行号对应上述工作树；“已验证”限定为每条依据写明的实验范围，不表示已在目标产品安装验证。事实与设计判断分别标注。
- **优先级**：P1 为应优先修复的生命周期或执行边界问题；P2 为有具体触发条件的正确性、确定性或验证缺口。同级按影响和证据强度排序。

## 第一部分 · 设计层评估

整体架构站得住，适合沿现有边界修补、收敛。

三个结构性优点：① Core/Platform/Extension 的职责边界落实到了代码，Core 未发现平台名称分支；② Asset 原始身份、owner/session 授权、冻结快照和 add-only 合并提供了实际约束；③ 整体输出事务、显式兼容性和故障注入测试，与多平台交付风险相称。

三个结构性问题：① 并发任务结束、Session 关闭、事务提交和 API 返回的失败语义没有完全衔接；② 路径规则分散重复，文件、目录与 glob 的存在性语义容易漂移；③ 测试更擅长证明内部一致，较少证明目标接受和转换后的语义保真。

AGENTS.md 应修三处表述：将权限保证限定为托管 API，明确受信任 Node 代码不处于安全沙箱；区分提交前失败与提交后临时目录清理失败；将脱敏保证限定到框架生成的信息和显式 secret 通道，不能承诺任意作者正文都不含秘密。固定生命周期和 add-only 模型值得保留。

## 第二部分 · 具体发现

### 1. P1：一个 Contributor 失败后，其他 Contributor 仍运行，Session 已关闭

- **位置**：[packages/core/src/resources/extensions.ts:369](../../../packages/core/src/resources/extensions.ts#L369)。
- **类别**：不变量失效。
- **陈述（事实）**：Contributor 收集使用提前拒绝的 `Promise.all()`，失败返回没有等待同批其他任务结束，导致任务继续使用已关闭的 Session。
- **依据**：用两个 Extension 构造完整 BuildSession：`fast` 的 Contributor 立即抛错，`slow` 等待可手动释放的 Promise。构建报告返回时，事件已依次出现 `start-fast → start-slow → close-slow → close-fast → close-platform`；随后释放 `slow`，才出现 `finish-slow → asset-scope-revoked`。其后报告的 `LATE_FAILURE` 不在已返回的报告中。逆序 close 本身正确，关闭时机错误；失败后的任务可能继续产生副作用，调用方也无法从报告掌握其结果。
- **修法**：等待同批任务全部 settled 后再聚合失败、进入关闭阶段；必要时加入协作取消，但取消不能替代等待。补“立即失败 + 被阻塞的同批任务”测试，并定向检查其他并发阶段的提前拒绝行为。**值得优先做**。
- **置信度**：已验证，完整 BuildSession 复现。

### 2. P1：Execution 超时只杀直接子进程，后代持有管道会延迟甚至阻止返回

- **位置**：[packages/core/src/services/execution.ts:196](../../../packages/core/src/services/execution.ts#L196)、[同文件:226](../../../packages/core/src/services/execution.ts#L226)。
- **类别**：不变量失效。
- **陈述（事实）**：超时调用 `child.kill('SIGKILL')`，而 Promise 等待 `close`；继承 stdout/stderr 的后代未被终止时，超时不能保证执行请求及时结束。
- **依据**：受管入口启动一个存活 1500ms、`stdio: 'inherit'` 的 Node 后代，入口自身持续等待。设置 `timeoutMs: 150`，实测约 **1572ms** 后才返回 `timed-out`。直接子进程被杀不等于其 stdio 管道已关闭。后代永久持有管道导致无界等待是据此推导的后果，未用永久挂起进程实测。
- **修法**：按受支持操作系统管理进程组或进程树，并为超时后的流关闭与结果返回设置有界收尾；补含继承管道后代的测试。需明确跨平台实现成本，但这是 Execution 承诺的一部分，**值得做**。
- **置信度**：已验证有限超时越界；无限等待后果为高置信推断。

### 3. P2：Codex stdio MCP 丢失环境变量重命名语义，还可能生成重复 env_vars

- **位置**：[packages/extensions/mcp/src/contributors/codex.ts:26](../../../packages/extensions/mcp/src/contributors/codex.ts#L26)、[packages/extensions/mcp/test/build-contributors.test.ts:43](../../../packages/extensions/mcp/test/build-contributors.test.ts#L43)。
- **类别**：横向不一致 / 设计缺陷 / 测试无效。
- **陈述（事实）**：把环境变量映射直接转换为 `Object.values()`，会丢掉服务端变量名；两个目标键引用同一来源时，还会输出本包 validator 拒绝的重复数组。
- **依据**：

  ```json
  { "API_TOKEN": { "env": "LOCAL_TOKEN" } }
  ```

  上述作者输入生成 `env_vars: ["LOCAL_TOKEN"]`，产物中不再保留 `API_TOKEN`。Contributor 仍报告 native transport/auth，未指出该映射不可保真。增加 `OTHER_TOKEN: { env: 'LOCAL_TOKEN' }` 后，输出 `env_vars: ["LOCAL_TOKEN", "LOCAL_TOKEN"]`，实际 Codex 包校验产生 `CODEX_MCP_ENV_VARS_INVALID`。Claude Code/OpenCode 的相应转换保留了目标键与来源变量的对应关系。已有测试 fixture 包含这种重命名，却只断言生成数组，没有验证服务端读到的变量名。
- **修法**：区分同名透传和重命名。同名透传去重；重命名若无法在运行时保真，应报告 unsupported，或设计明确的运行时桥接。不能通过构建时读取 secret 补救。增加服务端实际读取目标键的协议测试。**值得做**，并避免把各平台 env 语法强行统一。
- **置信度**：已验证产物信息丢失和本包 validator 拒绝；未在 Codex 安装环境执行该服务。

### 4. P2：提交后的 workDir 清理失败会覆盖成功报告，此时旧输出已被替换

- **位置**：[packages/core/src/project/project.ts:193](../../../packages/core/src/project/project.ts#L193)、[packages/core/src/lifecycle/build-environment.ts:63](../../../packages/core/src/lifecycle/build-environment.ts#L63)。
- **类别**：不变量失效 / 设计缺陷。
- **陈述（事实）**：`return result.report` 后的 `finally` 直接等待环境清理；删除临时目录失败可使 API 拒绝，但新 dist 已经提交。
- **依据**：构造包含旧产物的目录，运行提交成功的 BuildSession，再对环境 workRoot 的 `fs.rm()` 精确注入 EACCES。得到 `success: true, committed: true` 后，dispose 抛出原始错误；旧产物不存在，新产物存在。实验直接运行 BuildSession 与 dispose，重现了 Project 中 `try/finally` 的相同次序，未额外执行完整 Project 配置加载。原始清理错误还可包含临时路径。这揭示“任一阶段失败保留旧输出”与提交后清理失败之间没有明确语义。
- **修法**：把提交后的临时工作目录清理失败表达为脱敏 warning，保留明确的 committed 结果；不要为删除缓存失败再引入产物回滚。提交前错误、Session close 与事务内部恢复仍须遵守各自的回滚契约。同步明确 AGENTS.md 中失败的阶段边界。**值得做**。
- **置信度**：已验证提交及 dispose 的组合行为；Project 的返回覆盖由直接代码路径确认。

### 5. P2：Diagnostic.fieldPath 绕过脱敏，普通未知配置键即可进入稳定报告

- **位置**：[packages/core/src/services/diagnostics.ts:58](../../../packages/core/src/services/diagnostics.ts#L58)、[packages/core/src/config/resolver.ts:132](../../../packages/core/src/config/resolver.ts#L132)。
- **类别**：不变量失效。
- **陈述（事实）**：`message` 和 `hint` 被脱敏，`fieldPath` 字符串只复制并检查类型，作者可控键因此绕过稳定报告的脱敏边界。
- **依据**：在配置里加入未知键 `/tmp/private/token=FIXTURE_SECRET`。`CONFIG_FIELD_UNKNOWN` 的 message 被处理，但 `fieldPath` 保留完整原始键。复现不依赖恶意 Extension，也未读取任何真实凭据或环境值。
- **修法**：对 `fieldPath` 的字符串段制定安全输出规则；非法键可仅定位到安全父字段，避免“脱敏后的键”被误当作精确地址。增加整个序列化报告的泄漏断言，覆盖各自由文本入口。**值得做**。
- **置信度**：已验证配置解析及诊断输出。

### 6. P2：大小写与 NFC 冲突校验漏掉目录段

- **位置**：[packages/core/src/package/registry.ts:87](../../../packages/core/src/package/registry.ts#L87)；相近逻辑见 [packages/core/src/package/distributions.ts:33](../../../packages/core/src/package/distributions.ts#L33)、[packages/core/src/package/candidate-materializer.ts:60](../../../packages/core/src/package/candidate-materializer.ts#L60)。
- **类别**：不变量失效 / 横向不一致。
- **陈述（事实）**：冲突索引登记完整文件路径，没有登记祖先目录的原始拼写，不同子文件下的同名目录变体因此通过。
- **依据**：用合法 Core Asset 调用 `createBasePackage()`，以下两组都被接受：

  ```text
  A/x.txt       a/y.txt
  café/x.txt    café/y.txt
  ```

  第二组右侧目录的 é 为 `e + U+0301`。两个完整文件 collision key 不相等，也互不构成文件祖先，因此现有检查不命中。目录可能在某些文件系统合并、另一些文件系统分离，不符合声明的跨大小写/Unicode 冲突拒绝策略。这里实证的是逻辑 registry 接受，未跑完整跨操作系统物化矩阵。
- **修法**：在 Core 收敛一个路径索引，同时登记每一级目录的规范键、原始拼写和文件/目录身份，让 Package、Distribution、candidate 校验复用。增加与宿主文件系统无关的逻辑反例测试。**值得做**，这是比共享整个平台 validator 更明确的公共边界。
- **置信度**：已验证 registry 接受；跨文件系统后果未逐平台实测。

### 7. P2：同一 owner 并发首次编译，会在 workDir 初始化竞争中报 EEXIST

- **位置**：[packages/core/src/services/work-directories.ts:52](../../../packages/core/src/services/work-directories.ts#L52)。
- **类别**：不变量失效。
- **陈述（事实）**：owner 句柄在异步创建目录之后才缓存，并发首次请求会对同一个 hash 目录执行两次非 recursive mkdir。
- **依据**：直接并发调用 `directory(owner)` 可以复现。进一步使用同一 owner 的公开 Compiler Service，并发提交 **不同 job id** 的两个合法 `portable-node` 编译任务，得到一个成功、一个 EEXIST，排除了重复 job id 的误用解释。
- **修法**：在第一个 await 之前缓存初始化 Promise，所有请求等待同一个句柄；失败后删除未成功的初始化记录。仅将 mkdir 改为 recursive 不足以保证授权身份一致。补同 owner、不同任务的首次并发测试。**值得做，改动范围小**。
- **置信度**：已验证底层 registry 和公开 Compiler Service 两条路径。

### 8. P2：引用辅助函数混合文件、目录与 glob 语义，Cursor 已出现反例

- **位置**：[packages/platforms/cursor/src/package/validator.ts:75](../../../packages/platforms/cursor/src/package/validator.ts#L75)、[同文件:92](../../../packages/platforms/cursor/src/package/validator.ts#L92)。横向对照见下表。
- **类别**：横向不一致 / 设计缺陷。
- **陈述（事实）**：Cursor 对 glob 只检查静态目录前缀，既不能证明实际匹配组件，也不能验证第一个通配符之后的路径安全。
- **依据**：候选包只有 `commands/README.txt`，manifest 写 `commands: './commands/*.md'`，validator 返回零诊断；没有任何 `.md` 命中。写成 `commands: './commands/*/../../outside.md'` 也返回零诊断，因为安全检查忽略通配符后的部分。这里证明的是 validator 接受错误引用，不声称当前 generator 会生成该逃逸路径，也未证明目标产品会据此读取包外文件。

  | 平台与位置 | 当前语义及判断 |
  | --- | --- |
  | [Claude Code shared.ts:98](../../../packages/platforms/claude-code/src/package/validation/shared.ts#L98) | 通用 helper 接受精确文件或目录前缀；部分字段已有专门校验。调用方必须明确字段接受文件还是目录，不能由 helper 暗中决定。 |
  | [Codex shared.ts:130](../../../packages/platforms/codex/src/package/validation/shared.ts#L130) | 同样有文件/目录宽松查询；是否正确取决于具体字段，不宜一次性把全部调用改成精确文件。 |
  | [Cursor validator.ts:92](../../../packages/platforms/cursor/src/package/validator.ts#L92) | glob 被简化为目录存在，以上反例已验证。 |
  | [OpenCode validator.ts:46](../../../packages/platforms/opencode/src/package/validator.ts#L46) | Workspace 路径规则与执行入口的精确 Asset 检查分工有实际产品语义，差异应保留。 |
  | [Pi validator.ts:31](../../../packages/platforms/pi/src/package/validator.ts#L31) | Package 内路径、发现目录和 gallery 的精确引用不等价，差异应保留。 |
  | Antigravity | 没有同构的 manifest 组件引用模型，不应强接一套统一 validator。 |

- **修法（判断）**：值得共享的是小范围纯函数：路径安全、Asset 集合查询和共同反例语料；查询要显式选择 file/directory/glob。glob 使用与声明语法相符的匹配，并先对完整路径做安全检查。Platform 字段 schema、Hooks 事件及 MCP 语法继续独立。官方包只能经公开 SDK 引用公共实现，不应绕过包边界。单为 `isRecord` 或 `report` 的几行重复扩大公共 API，收益不够，**知道即可**。
- **置信度**：Cursor 反例已验证；抽取范围为有代码依据的设计判断。

### 9. P2：诊断排序不是全序，同一诊断集合可因完成顺序输出不同字节

- **位置**：[packages/core/src/services/diagnostics.ts:91](../../../packages/core/src/services/diagnostics.ts#L91)。
- **类别**：不变量失效。
- **陈述（事实）**：排序键未覆盖 `fieldPath`、phase、severity、column、hint 等可区分字段，键相同的不同诊断仍保留插入顺序。
- **依据**：创建两条 owner、code、message 相同，只有 `fieldPath: ['a']` 与 `['b']` 不同的诊断。按 a/b 和 b/a 两种顺序提交，序列化 `registry.diagnostics` 得到不同结果。并发 Contributor 可以产生这种插入顺序差异，稳定排序算法本身不能提供集合的确定性顺序。
- **修法**：保留现有易读主排序键，再以规范化诊断的完整稳定表示作为 tie-breaker，确保不同可观察诊断有确定顺序。补同一集合不同排列的测试；不要排序本身有语义顺序的字段数组。**值得做，改动范围小**。
- **置信度**：已验证诊断 registry 的排列反例。

### 10. P2：Cursor 的“Schema compatible”测试没有执行完整 schema 校验

- **位置**：[packages/platforms/cursor/test/platform.test.ts:103](../../../packages/platforms/cursor/test/platform.test.ts#L103)、[冻结 schema fixture](../../../packages/platforms/cursor/test/golden/plugin.schema.json)。
- **类别**：测试无效 / 契约漂移。
- **陈述（事实）**：辅助断言只检查根字段白名单、required 和 name pattern，未验证其他字段的类型、引用或组合约束，因而不能作为完整官方契约验收。
- **依据**：`keywords: [17]` 违反 fixture 中的字符串数组约束，当前 schema helper 未检查该字段，生产 validator 也接受这个输入。固定 schema hash 只能证明 fixture 身份，无法弥补未执行的规则。并非整个测试无效：现有断言仍能发现根字段、必填项和 name 的相应错误，但其证明范围明显小于完整 schema。
- **修法**：用支持该 schema dialect 的真实 JSON Schema validator 校验产物，并加入每次只破坏一个字段的非法 fixture；golden 继续承担字节稳定性职责。目标运行期语义另用加载或协议测试验证。**值得做**，比继续增加合法 golden 更直接。
- **置信度**：已验证 helper 范围、schema 反例和生产 validator 的接受行为。

### 横向审视与未发现问题的边界

- **Asset 授权、mode 与 options 冻结：所审范围内这块干净。** 原始对象身份、owner/session 授权和 JSON 快照不是纯类型承诺；未发现通过托管 API 伪造 Asset、跨 owner 复用、非法 mode 或可变 Platform options 的绕过。该结论不等于第三方 Node 代码被隔离在 OS 沙箱内。
- **add-only 合并与 Core 平台无关性：所审范围内这块干净。** Contributor 读取同一 base，Core 按稳定 owner 顺序处理，字段占用和继承 Asset 校验有实现支撑，未发现替换完整 Document/已有字段或借完成顺序覆盖内容的路径。Core 未发现平台名称分支。
- **事务主流程：有实质性防护。** 锁、恢复、stage、校验、备份、swap 与恢复路径有真实故障注入测试，不能说“只测 happy path”。发现 4 是外围环境清理与结果语义的缺口，不据此否定整个事务实现。
- **Session 关闭：顺序与时机应分开看。** 已审路径的逆序规则成立，主要问题是发现 1 的同批任务尚未完成，以及发现 4 的外层清理错误。
- **HTTP secret：未发现构建时读取环境值的路径。** 所审转换保留 `{ env }` 的引用语义；发现 3 发生在 stdio 的变量名转换，发现 5 是诊断文本通道，两者都不应误报成构建器读取了真实 secret。
- **Hooks/MCP 横向共享应有边界。** 扩展的通用收集流程与资源身份可以共享，平台事件名、协议和 env 表达有真实差异，保持独立更合理。六平台不是六份必须完全相同的 validator。
- **deliveryType/capabilities 暂未发现不合身的强行统一。** 现有值能解释 plugin、workspace 等实际交付差别，本轮没有足够证据要求重做该模型。
- **opaque Platform Component 有合理目的。** 它把 payload 解释权、渲染和 manifest 注册留给 Platform，同时让 Core 维护 envelope、来源与合并。当前两个官方 Extension 未使用该通道，值得冻结其能力表面，暂缓继续扩展；但存在公共 SDK/第三方使用面，不能仅据官方零调用认定死代码。是否删除需要外部使用证据。
- **不因文件大或单实现接口判过度设计。** Compiler、Asset 与 Package registry 汇集了真实的不变量处理，行数本身不足以支持拆分。优先收敛重复的路径索引和异步资源收尾，收益比机械拆类明确。未据此凑“死代码”发现。
- **测试并非整体无效。** Asset owner、事务失败及 Watch 恢复有失败路径覆盖；本轮检索未发现以缺少 fixture 为理由的大面积 skip。剩余重点是并发故障、资源收尾和目标契约，而不是单纯增加测试行数。

### 外部契约核验及不确定项

**Cursor 的 glob 本身不构成已确认漂移。** 2026-09-07 取得的[官方 plugin.schema.json](https://raw.githubusercontent.com/cursor/plugins/main/schemas/plugin.schema.json) 中，commands/agents/skills 的描述明确包含 “Glob pattern(s) or path(s)”。其 SHA-256 为 `a393b758901803fcf5cfe0d77bda8a83e987d32c3377dfce2d9edf445af884ed`，与仓库 fixture 一致。因此“Cursor 无公开 schema”“glob 没有官方说明”这两个前提需要更新；发现 8 指向本地 validator 的错误匹配判断。未实测 Cursor 安装后的组件发现行为，不能把文档/schema 证据扩展为运行时验收。外部链接跟随 main，后续核验应同时比较记录的 hash。

Codex marketplace 的目标接受性仍未验证。Claude Code `lspServers`、`outputStyles`、`experimental`、`dependencies` 等字段缺少形态校验，是用户已指出的剩余表面；本轮未独立完成逐字段权威工具复现，因此不另列成已验证发现。Pi、OpenCode、Antigravity 的目标产品契约遵循用户已有一手核验，不重复安装验证。

### 验证记录与使用限制

审计期间运行了以下六个测试文件，共 **77 个测试通过**：

```text
packages/core/test/output/transaction.test.ts
packages/core/test/package/package-registry.test.ts
packages/core/test/services/asset-registry.test.ts
packages/test/test/platforms/secondary-platforms.test.ts
packages/platforms/claude-code/test/platform.test.ts
packages/platforms/codex/test/platform.test.ts
```

另在 `/tmp/aaplugin-review-20260907/` 编写独立探针，通过 TS loader 读取工作树源码，复现本文具体反例；没有使用真实 secret。探针包括 `probes.mjs`、`lifecycle.mjs`、`platform-probes.mjs` 和 `final-probes.mjs`，属于临时取证文件，未入库，后续可能被清理。每条发现已在正文保留输入、调用边界和预期观测，不应把临时文件可用性当作长期验证保障。

操作记录限制：上述六文件 Vitest 验证曾在仓库工作目录执行，未遵守本次审计要求的“验证命令仅在 /tmp 执行”；后续独立探针在 /tmp 执行。不能将本次过程描述为全部命令都在 /tmp。审计未修改实现代码，也未执行完整测试套件、全量 build/lint/typecheck 或全部目标产品安装。本文件是有边界的审计记录，不是全仓无缺陷证明。

建议先处理发现 1、2 的任务收尾，再处理发现 4、7 的资源生命周期；路径索引和诊断规范化可以独立推进。平台侧先修发现 3 的语义丢失，再补发现 8、10 的独立契约验证。其余抽象收敛不必与这些修复绑定为一次大重构。
