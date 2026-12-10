import type { BuiltHook } from '../build.js';
import { HOOK_RUNTIME_BASENAME } from '../constants.js';
import { eventName } from '../discovery.js';
import { HOOK_PROCESS_SOURCE } from './process.js';

/** 运行时 Platform integration 需要的单个 Hook 静态描述。 */
interface RuntimeHookDescriptor {
  /** 规范 Hook ID。 */
  readonly id: string;
  /** 规范事件名。 */
  readonly event: string;
  /** 工具事件使用的可选正则 matcher。 */
  readonly matcher?: string;
  /** 子进程超时毫秒数。 */
  readonly timeout: number;
}

/**
 * 把 Built Hook 转换为不含函数和源码路径的运行时描述。
 *
 * @param hook 已完成平台中立 Bundle 的 Hook。
 * @param matcher 当前 Platform 合并后的 matcher。
 * @param timeout 当前 Platform 合并后的超时秒数。
 * @returns 可安全嵌入生成运行时代码的静态 JSON 数据。
 */
export function runtimeHookDescriptor(
  hook: BuiltHook,
  matcher: string | undefined,
  timeout: number | undefined,
): RuntimeHookDescriptor {
  return Object.freeze({
    id: hook.id,
    event: eventName(hook.definition),
    ...(matcher === undefined ? {} : { matcher }),
    timeout: Math.max(1, Math.round((timeout ?? 30) * 1_000)),
  });
}

/**
 * 创建 OpenCode runtime Plugin 源码。
 *
 * 生成代码只依赖 Node 内置模块，通过子进程运行同一平台中立 Handler；Plugin
 * 自身负责把 OpenCode callback 输入规范化，并把决策应用回 callback output。
 *
 * @param hooks 已筛选为 OpenCode 支持事件的静态描述。
 * @returns 可直接放入 `.opencode/plugins` 的 ESM 源码。
 */
export function createOpenCodePluginSource(hooks: readonly RuntimeHookDescriptor[]): string {
  return `
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const hooks = ${JSON.stringify(hooks)};
const pluginFile = fileURLToPath(import.meta.url);
const workspaceRoot = path.resolve(path.dirname(pluginFile), '../..');

function matches(hook, input) {
  if (!hook.matcher || hook.matcher === '*') return true;
  const subject = input.tool_name || input.toolName || input.tool?.name || '';
  return new RegExp(hook.matcher).test(subject);
}

${HOOK_PROCESS_SOURCE}

async function run(event, input, output, directory) {
  const results = [];
  for (const hook of hooks.filter(candidate => candidate.event === event && matches(candidate, input))) {
    const handler = path.join(workspaceRoot, '.opencode', ${JSON.stringify(HOOK_RUNTIME_BASENAME)}, hook.id, 'handler.mjs');
    const result = await executeHook(hook, handler, 'opencode', {
      ...input, session_id: input.session_id ?? input.sessionID ?? '', cwd: directory, hook_event_name: hook.event,
    }, { cwd: directory, pluginRoot: workspaceRoot, pluginData: path.join(workspaceRoot, '.opencode', 'data') });
    if (!result) continue;
    results.push(result);
    if (result.updatedInput && output && typeof output === 'object') output.args = result.updatedInput;
    if (result.additionalContext && output && Array.isArray(output.parts))
      output.parts.push({ type: 'text', text: result.additionalContext, synthetic: true });
    if (result.decision === 'deny' || result.decision === 'block'
      || (event === 'Stop' && result.decision === 'continue')
      || (event === 'SessionStart' && result.decision === 'stop'))
      throw new Error(result.reason || 'Blocked by aaplugin Hook.');
  }
  return results;
}

export default async function aapluginHooks(context = {}) {
  const directory = context.directory || workspaceRoot;
  const sessions = new Map();
  let disposed = false;
  const hasStartup = hooks.some(hook => hook.event === 'SessionStart');
  function startup(sessionID) {
    if (disposed || !hasStartup || typeof sessionID !== 'string' || !sessionID) return undefined;
    let state = sessions.get(sessionID);
    if (!state) {
      state = { ready: undefined };
      sessions.set(sessionID, state);
      state.ready = run('SessionStart', { session_id: sessionID, source: 'startup' }, undefined, directory)
        .then(results => results.map(result => result.additionalContext).filter(text => typeof text === 'string' && text.length > 0));
    }
    return state;
  }
  return {
    'experimental.chat.system.transform': async (input, output) => {
      const state = startup(input.sessionID);
      if (!state) return;
      const texts = await state.ready;
      if (sessions.get(input.sessionID) !== state) return;
      for (const text of texts) {
        if (!output.system.includes(text)) output.system.push(text);
      }
    },
    'chat.message': (input, output) => run('UserPromptSubmit', {
      ...input, prompt: (output.parts || []).filter(part => part.type === 'text').map(part => part.text || '').join('\\n'),
    }, output, directory),
    'tool.execute.before': (input, output) => run('PreToolUse', { ...input, tool_name: input.tool, tool_input: output.args, tool_use_id: input.callID }, output, directory),
    'tool.execute.after': (input, output) => run('PostToolUse', { ...input, tool_name: input.tool, tool_input: input.args, tool_use_id: input.callID, tool_response: output.output }, output, directory),
    event: async ({ event }) => {
      const sessionID = event?.properties?.info?.id ?? event?.properties?.sessionID;
      if (event?.type === 'session.created') {
        await startup(sessionID)?.ready;
        return;
      }
      if (event?.type === 'server.instance.disposed') {
        disposed = true;
        sessions.clear();
        return;
      }
      if (event?.type === 'session.deleted') sessions.delete(sessionID);
      const mapping = {
        'session.deleted': 'SessionEnd',
        'session.compacted': 'PostCompact',
        'session.idle': 'Stop',
      };
      const canonical = mapping[event?.type];
      if (canonical) await run(canonical, { ...event, session_id: sessionID ?? '' }, undefined, directory);
    },
  };
}
`;
}

/**
 * 创建 Pi Extension 源码。
 *
 * @param hooks 已筛选为 Pi 支持事件的静态描述。
 * @param pluginName 与 Hook ID 一起标识当前分支中的启动消息，区分不同插件的同名 Hook。
 * @returns 默认导出 Pi Extension 工厂的 Node ESM 源码。
 */
export function createPiExtensionSource(hooks: readonly RuntimeHookDescriptor[], pluginName: string): string {
  return `
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const hooks = ${JSON.stringify(hooks)};
const extensionFile = fileURLToPath(import.meta.url);
const packageRoot = path.resolve(path.dirname(extensionFile), '..');
const events = {
  SessionStart: 'session_start',
  SessionEnd: 'session_shutdown',
  UserPromptSubmit: 'input',
  PreToolUse: 'tool_call',
  PostToolUse: 'tool_result',
  PreCompact: 'session_before_compact',
  PostCompact: 'session_compact',
  Stop: 'agent_end',
};

function matches(hook, input) {
  if (!hook.matcher || hook.matcher === '*') return true;
  const subject = input.tool_name || input.toolName || input.tool?.name || '';
  return new RegExp(hook.matcher).test(subject);
}

${HOOK_PROCESS_SOURCE}

export default function aapluginHooks(pi) {
  for (const hook of hooks) {
    const nativeEvent = events[hook.event];
    if (!nativeEvent) continue;
    pi.on(nativeEvent, async (event, context) => {
      const input = { ...event, session_id: context?.sessionManager?.getSessionId?.() ?? '', cwd: context?.cwd || process.cwd(), hook_event_name: hook.event };
      if (!matches(hook, input)) return undefined;
      const handler = path.join(packageRoot, 'extensions', ${JSON.stringify(HOOK_RUNTIME_BASENAME)}, hook.id, 'handler.mjs');
      const result = await executeHook(hook, handler, 'pi', input, { cwd: input.cwd, pluginRoot: packageRoot, pluginData: path.join(packageRoot, '.pi-data') });
      if (!result) return undefined;
      if (hook.event === 'SessionStart' && result.additionalContext) {
        // 重载会重建扩展实例，只对照当前分支中经压缩后仍有效的最近一次同源消息。
        const hookId = ${JSON.stringify(pluginName)} + ':' + hook.id;
        const previous = context?.sessionManager?.buildContextEntries?.().findLast(entry =>
          entry.type === 'custom_message' && entry.customType === 'aaplugin-hook' && entry.details?.hookId === hookId);
        if (previous?.content !== result.additionalContext)
          pi.sendMessage({ customType: 'aaplugin-hook', content: result.additionalContext, details: { hookId }, display: false }, { triggerTurn: false });
      }
      if (hook.event === 'PreToolUse' && result.decision === 'deny')
        return { block: true, reason: result.reason || 'Blocked by aaplugin Hook.' };
      if (hook.event === 'UserPromptSubmit' && result.decision === 'deny')
        return { action: 'handled' };
      return undefined;
    });
  }
}
`;
}
