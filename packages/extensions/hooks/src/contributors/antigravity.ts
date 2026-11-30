import type { ContributionContext, JsonValue, PlatformContributor } from '@aaplugin/kit/sdk';
import type { BuiltHooks } from '../build.js';
import { HOOK_RUNTIME_BASENAME } from '../constants.js';
import { eventName } from '../discovery.js';
import {
  addHookRuntime,
  addJsonAsset,
  appliesToPlatform,
  collector,
  finishContribution,
  reportSupport,
  resolveOptions,
  type HookEventSupport,
} from './common.js';

/** Antigravity 对 canonical Hook 事件的固定映射。 */
const EVENTS: Readonly<Record<string, HookEventSupport>> = Object.freeze({
  SessionStart: { supported: true, level: 'native', nativeEvent: 'SessionStart', reason: 'Antigravity supports SessionStart.' },
  SessionEnd: { supported: false, level: 'unsupported', reason: 'Antigravity has no documented session-end Hook.' },
  UserPromptSubmit: { supported: false, level: 'unsupported', reason: 'Antigravity has no documented prompt-submit Hook.' },
  PreToolUse: { supported: true, level: 'native', nativeEvent: 'PreToolUse', reason: 'Antigravity supports PreToolUse.' },
  PermissionRequest: { supported: false, level: 'unsupported', reason: 'Antigravity has no distinct permission request Hook.' },
  PostToolUse: { supported: true, level: 'native', nativeEvent: 'PostToolUse', reason: 'Antigravity supports PostToolUse.' },
  PreCompact: { supported: false, level: 'unsupported', reason: 'Antigravity has no documented pre-compaction Hook.' },
  PostCompact: { supported: false, level: 'unsupported', reason: 'Antigravity has no documented post-compaction Hook.' },
  SubagentStart: { supported: false, level: 'unsupported', reason: 'Antigravity has no documented subagent-start Hook.' },
  SubagentStop: { supported: false, level: 'unsupported', reason: 'Antigravity has no documented subagent-stop Hook.' },
  Stop: { supported: true, level: 'native', nativeEvent: 'Stop', reason: 'Antigravity supports Stop.' },
});

/** Antigravity 使用 matcher + hooks 分组结构的工具事件集合。 */
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse']);

/** Antigravity Contributor 只追加根 hooks.json 和支持事件的 Handler。 */
export const antigravityContributor: PlatformContributor<BuiltHooks> = Object.freeze({
  platform: 'antigravity',
  platformApiVersion: '1',
  /** 以只读 Built State 追加 Antigravity 的 Hook 文档和兼容性。 */
  async contribute(context: ContributionContext, built: Readonly<BuiltHooks>) {
    /** output 汇聚根 Asset 和完整 compatibility。 */
    const output = collector();
    /** events 按 Antigravity 规范分别生成分组工具事件或扁平生命周期事件。 */
    const events: Record<string, Readonly<Record<string, JsonValue>>[]> = {};
    for (const hook of built.hooks) {
      /** event 选择固定支持项。 */
      const event = eventName(hook.definition);
      /** support 对平台限定事件不伪造 fallback。 */
      const support = appliesToPlatform(hook, 'antigravity')
        ? EVENTS[event] ?? { supported: false, level: 'unsupported' as const, reason: `Antigravity does not recognize ${event}.` }
        : { supported: false, level: 'unsupported' as const, reason: 'The Hook explicitly targets another Platform.' };
      /** options 已由共享 validate Schema 约束。 */
      const options = resolveOptions(hook, 'antigravity');
      /** matcher 只对工具事件生效；扁平事件没有 matcher。 */
      const matcherNative = TOOL_EVENTS.has(support.nativeEvent ?? '');
      reportSupport(output, hook, 'antigravity', support, options, {
        matcherNative, statusNative: false,
      });
      if (!support.supported || support.nativeEvent === undefined)
        continue;
      addHookRuntime(output, hook, 'hooks');
      /** Antigravity Hook 以插件根目录为 cwd 运行，直接使用相对路径调用 Handler。 */
      const handler: Readonly<Record<string, JsonValue>> = Object.freeze({
        type: 'command',
        command: `node ./hooks/${hook.id}/handler.mjs antigravity`,
        ...(options.timeout === undefined ? {} : { timeout: Math.max(1, Math.ceil(options.timeout)) }),
      });
      if (matcherNative) {
        (events[support.nativeEvent] ??= []).push(Object.freeze({
          matcher: options.matcher ?? '*',
          hooks: Object.freeze([handler]),
        }));
      } else {
        (events[support.nativeEvent] ??= []).push(handler);
      }
    }
    if (Object.keys(events).length > 0) {
      await addJsonAsset(
        context,
        output,
        'hooks.json',
        { [HOOK_RUNTIME_BASENAME]: events } as unknown as JsonValue,
        built.hooks.map(hook => `hook:${hook.id}`),
      );
    }
    return finishContribution(output);
  },
});
