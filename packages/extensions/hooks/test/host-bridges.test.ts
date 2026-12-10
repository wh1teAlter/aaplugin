import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createProject, runProject } from './fixture.js';

/** 子进程用于模拟宿主的 execPath 与 PATH，而不改写测试进程环境。 */
const execute = promisify(execFile);

/** 构建实际语义 Hook 与两种原生桥接产物。 */
async function fixture(definition?: string) {
  const root = await createProject({
    hooks: [{
      id: 'startup',
      imports: 'import { readFileSync } from \'node:fs\';',
      definition: definition ?? `{
        event: 'SessionStart',
        run(input) {
          return { decision: 'continue', additionalContext: JSON.stringify({ session: input.sessionId, cwd: input.cwd, actualCwd: process.cwd(), marker: readFileSync('marker.txt', 'utf8') }) };
        },
      }`,
    }],
    configImports: 'import openCode from \'@aaplugin/platform-opencode\'; import pi from \'@aaplugin/platform-pi\';',
    configFields: 'platforms: [openCode(), pi()],',
  });
  const workspace = path.join(root, 'business');
  await fs.mkdir(workspace);
  await fs.writeFile(path.join(workspace, 'marker.txt'), 'business');
  const report = await runProject({ cwd: root, command: 'build' });
  expect(report.success, JSON.stringify(report.diagnostics)).toBe(true);
  /** OpenCode 1.x 只从 plugins 顶层自动发现 .ts 和 .js 文件。 */
  const pluginDir = path.join(root, 'dist/opencode/workspace/.opencode/plugins');
  const entries = (await fs.readdir(pluginDir)).filter(name => /\.(?:js|ts)$/u.test(name));
  expect(entries).toEqual(['aaplugin-hooks.js']);
  return {
    root, workspace,
    opencode: path.join(pluginDir, entries[0]!),
    pi: path.join(root, 'dist/pi/package/extensions/aaplugin-hooks.mjs'),
  };
}

describe('generated SessionStart host bridges', () => {
  it('delivers OpenCode startup context through the session system transform without blocking continue', async () => {
    const current = await fixture();
    const plugin = await (await import(pathToFileURL(current.opencode).href)).default({ directory: current.workspace });
    await plugin.event({ event: { type: 'session.created', properties: { info: { id: 'session-one' } } } });
    const output = { system: [] as string[] };
    await plugin['experimental.chat.system.transform']({ sessionID: 'session-one' }, output);
    await plugin['experimental.chat.system.transform']({ sessionID: 'session-one' }, output);
    expect(output.system).toHaveLength(1);
    expect(JSON.parse(output.system[0]!)).toEqual({ session: 'session-one', cwd: current.workspace, actualCwd: await fs.realpath(current.workspace), marker: 'business' });
    const nextTurn = { system: [] as string[] };
    await plugin['experimental.chat.system.transform']({ sessionID: 'session-one' }, nextTurn);
    expect(nextTurn).toEqual(output);
    const anonymous = { system: [] as string[] };
    await plugin['experimental.chat.system.transform']({}, anonymous);
    expect(anonymous.system).toEqual([]);
  });

  it('sends Pi startup context without a model turn and runs the handler in the business workspace', async () => {
    const current = await fixture();
    const handlers = new Map<string, (...args: any[]) => Promise<unknown>>();
    const messages: { message: { content: string; display: boolean }; options: { triggerTurn: boolean } }[] = [];
    (await import(pathToFileURL(current.pi).href)).default({
      on: (event: string, handler: (...args: any[]) => Promise<unknown>) => handlers.set(event, handler),
      sendMessage: (message: any, options: any) => messages.push({ message, options }),
    });
    const result = await handlers.get('session_start')!({ type: 'session_start' }, {
      cwd: current.workspace,
      sessionManager: { getSessionId: () => 'pi-session' },
    });
    expect(result).toBeUndefined();
    expect(messages).toHaveLength(1);
    expect(messages[0]!.message.display).toBe(false);
    expect(messages[0]!.options.triggerTurn).toBe(false);
    expect(JSON.parse(messages[0]!.message.content)).toEqual({ session: 'pi-session', cwd: current.workspace, actualCwd: await fs.realpath(current.workspace), marker: 'business' });
  });

  it('deduplicates Pi startup against the latest matching context entry across extension reloads', async () => {
    const current = await fixture();
    const register = (await import(pathToFileURL(current.pi).href)).default;
    const branch: Record<string, unknown>[] = [];
    const context = { cwd: current.workspace, sessionManager: {
      getSessionId: () => 'pi-session', buildContextEntries: () => branch,
    } };
    /** 每次重载重新注册，只有 Pi 当前分支的消息跨实例保留。 */
    async function start(reason: string) {
      const handlers = new Map<string, (...args: any[]) => Promise<unknown>>();
      register({
        on: (event: string, handler: (...args: any[]) => Promise<unknown>) => handlers.set(event, handler),
        sendMessage: (message: Record<string, unknown>) => branch.push({ type: 'custom_message', ...message }),
      });
      await handlers.get('session_start')!({ type: 'session_start', reason }, context);
    }
    await start('startup');
    await start('reload');
    expect(branch).toHaveLength(1);
    await fs.writeFile(path.join(current.workspace, 'marker.txt'), 'updated');
    await start('resume');
    expect(branch).toHaveLength(2);
    await fs.writeFile(path.join(current.workspace, 'marker.txt'), 'business');
    await start('reload');
    expect(branch).toHaveLength(3);
    branch.length = 0;
    await start('fork');
    expect(branch).toHaveLength(1);
  });

  it('uses PATH Node even when the host execPath is not a Node interpreter', async () => {
    const current = await fixture();
    const script = `
process.execPath = '/unavailable-standalone-host';
const plugin = await (await import(${JSON.stringify(pathToFileURL(current.opencode).href)})).default({ directory: ${JSON.stringify(current.workspace)} });
const output = { system: [] };
await plugin['experimental.chat.system.transform']({ sessionID: 'standalone' }, output);
process.stdout.write(JSON.stringify(output.system.map(text => JSON.parse(text).marker)));
`;
    const result = await execute(process.execPath, ['--input-type=module', '--eval', script], { timeout: 10_000, maxBuffer: 64 * 1024 });
    expect(result.stdout).toBe('["business"]');
    expect(result.stderr).toBe('');
  });

  it('isolates concurrent OpenCode startups, awaits completion and discards deleted-session context', async () => {
    /** 本地 HTTP response 是显式的跨进程同步门，不依赖任意等待时长。 */
    const responses = new Map<string, ServerResponse>();
    const waiters = new Map<string, (response: ServerResponse) => void>();
    const calls: string[] = [];
    const tasks: Promise<unknown>[] = [];
    const server = createServer((request, response) => {
      const id = request.url!.slice(1);
      calls.push(id);
      responses.set(id, response);
      waiters.get(id)?.(response);
      waiters.delete(id);
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    /** 提前到达和稍后到达的请求使用同一个同步入口。 */
    const arrived = (id: string) => responses.has(id)
      ? Promise.resolve(responses.get(id)!)
      : new Promise<ServerResponse>(resolve => waiters.set(id, resolve));
    try {
      const current = await fixture(`{
        event: 'SessionStart', timeout: 5,
        async run(input) {
          const response = await fetch(readFileSync('gate-url.txt', 'utf8') + '/' + input.sessionId);
          return { decision: 'continue', additionalContext: await response.text() };
        },
      }`);
      const address = server.address();
      if (address === null || typeof address === 'string')
        throw new Error('Expected a TCP fixture server.');
      await fs.writeFile(path.join(current.workspace, 'gate-url.txt'), `http://127.0.0.1:${address.port}`);
      const plugin = await (await import(pathToFileURL(current.opencode).href)).default({ directory: current.workspace });
      const created = (id: string) => plugin.event({ event: { type: 'session.created', properties: { info: { id } } } });
      const first = { system: [] as string[] };
      const second = { system: [] as string[] };
      /** 第一个 system callback 可以早于 session.created callback。 */
      const firstLoad = plugin['experimental.chat.system.transform']({ sessionID: 'first' }, first);
      tasks.push(firstLoad);
      const firstResponse = await Promise.race([arrived('first'), firstLoad.then(() => {
        throw new Error('Startup completed before the gate.');
      })]);
      const firstEvent = created('first');
      const secondEvent = created('second');
      tasks.push(firstEvent, secondEvent);
      const secondResponse = await Promise.race([arrived('second'), secondEvent.then(() => {
        throw new Error('Startup completed before the gate.');
      })]);
      expect(first.system).toEqual([]);
      secondResponse.end('second-context');
      await secondEvent;
      await plugin['experimental.chat.system.transform']({ sessionID: 'second' }, second);
      expect(second.system).toEqual(['second-context']);
      expect(first.system).toEqual([]);
      firstResponse.end('first-context');
      await Promise.all([firstLoad, firstEvent]);
      expect(first.system).toEqual(['first-context']);
      expect(calls).toEqual(['first', 'second']);

      const deleted = { system: [] as string[] };
      const deletedLoad = plugin['experimental.chat.system.transform']({ sessionID: 'deleted' }, deleted);
      tasks.push(deletedLoad);
      const deletedResponse = await Promise.race([arrived('deleted'), deletedLoad.then(() => {
        throw new Error('Startup completed before the gate.');
      })]);
      await plugin.event({ event: { type: 'session.deleted', properties: { info: { id: 'deleted' } } } });
      deletedResponse.end('must-not-be-injected');
      await deletedLoad;
      expect(deleted.system).toEqual([]);
      await plugin.event({ event: { type: 'server.instance.disposed', properties: {} } });
      const disposed = { system: [] as string[] };
      await plugin['experimental.chat.system.transform']({ sessionID: 'disposed' }, disposed);
      expect(disposed.system).toEqual([]);
      expect(calls).toEqual(['first', 'second', 'deleted']);
    } finally {
      for (const response of responses.values()) {
        if (!response.writableEnded)
          response.end('cleanup');
      }
      await Promise.allSettled(tasks);
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  }, 15_000);

  it('reports missing PATH Node without leaking its host error', async () => {
    const current = await fixture();
    const script = `
const plugin = await (await import(${JSON.stringify(pathToFileURL(current.opencode).href)})).default({ directory: ${JSON.stringify(current.workspace)} });
try {
  await plugin['experimental.chat.system.transform']({ sessionID: 'missing-node' }, { system: [] });
} catch (error) {
  process.stdout.write(error.message);
}
`;
    const result = await execute(process.execPath, ['--input-type=module', '--eval', script], {
      timeout: 5_000, maxBuffer: 64 * 1024, env: { ...process.env, PATH: current.workspace },
    });
    expect(result.stdout).toBe('aaplugin Hook failed: SPAWN_FAILED.');
    expect(result.stderr).toBe('');
  });

  it('passes real newlines between multiple OpenCode prompt text parts', async () => {
    const current = await fixture('{ event: \'UserPromptSubmit\', run(input) { return { decision: \'allow\', additionalContext: JSON.stringify({ prompt: input.prompt }) }; } }');
    const plugin = await (await import(pathToFileURL(current.opencode).href)).default({ directory: current.workspace });
    const output = { parts: [{ type: 'text', text: 'first' }, { type: 'file', url: 'file:///fixture' }, { type: 'text', text: 'second' }] };
    await plugin['chat.message']({ sessionID: 'prompt-session' }, output);
    expect(JSON.parse(output.parts.at(-1)!.text!)).toEqual({ prompt: 'first\nsecond' });
  });

  it('settles timeout even when a descendant keeps the handler pipes open', async () => {
    const current = await fixture('{ event: \'SessionStart\', timeout: 1, run() { return { decision: \'continue\' }; } }');
    const pidFile = path.join(current.workspace, 'descendant.pid');
    /** 故障子进程保持继承管道，测试结束时显式清理它。 */
    await fs.writeFile(path.join(current.root, 'dist/opencode/workspace/.opencode/aaplugin-hooks/startup/handler.mjs'), `
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: ['ignore', 'inherit', 'inherit'] });
writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
setInterval(() => {}, 1000);
`);
    let guard: ReturnType<typeof setTimeout> | undefined;
    try {
      const plugin = await (await import(pathToFileURL(current.opencode).href)).default({ directory: current.workspace });
      const outcome = plugin['experimental.chat.system.transform']({ sessionID: 'descendant' }, { system: [] })
        .then(() => 'unexpected success', (error: Error) => error.message);
      const deadline = new Promise<string>((resolve) => {
        guard = setTimeout(() => resolve('still waiting for inherited pipes'), 3_000);
      });
      expect(await Promise.race([outcome, deadline])).toBe('aaplugin Hook failed: TIMEOUT.');
    } finally {
      clearTimeout(guard);
      const pid = await fs.readFile(pidFile, 'utf8').catch(() => '');
      if (pid) {
        try {
          process.kill(Number(pid), 'SIGKILL');
        } catch {
          // 已退出的后代无需再次清理。
        }
      }
    }
  });

  it.each([
    ['malformed JSON', 'process.stdout.write("not-json");', 'OUTPUT_INVALID'],
    ['scalar JSON', 'process.stdout.write("42");', 'OUTPUT_INVALID'],
    ['handler failure', 'process.stderr.write("PRIVATE_FAILURE"); process.exitCode = 2;', 'HANDLER_FAILED'],
    ['large stdout', 'process.stdout.write("x".repeat(2 * 1024 * 1024));', 'OUTPUT_TOO_LARGE'],
    ['large stderr', 'process.stderr.write("x".repeat(2 * 1024 * 1024));', 'OUTPUT_TOO_LARGE'],
    ['timeout', 'setInterval(() => {}, 1000);', 'TIMEOUT'],
  ])('bounds a corrupted installed handler: %s', async (_name, source, code) => {
    const current = await fixture('{ event: \'SessionStart\', timeout: 1, run() { return { decision: \'continue\' }; } }');
    /** 故障注入模拟安装后的程序损坏，不属于生产构建的后处理。 */
    await fs.writeFile(path.join(current.root, 'dist/opencode/workspace/.opencode/aaplugin-hooks/startup/handler.mjs'), source);
    const plugin = await (await import(pathToFileURL(current.opencode).href)).default({ directory: current.workspace });
    await expect(plugin['experimental.chat.system.transform']({ sessionID: 'fault' }, { system: [] }))
      .rejects.toThrow(`aaplugin Hook failed: ${code}.`);
  });
});
