/** 两个宿主桥接共享的有界 Node 子进程协议；执行时才读取宿主环境。 */
export const HOOK_PROCESS_SOURCE = String.raw`
const HOOK_INPUT_LIMIT = 1024 * 1024;
const HOOK_OUTPUT_LIMIT = 1024 * 1024;

function executeHook(hook, handler, platform, input, context) {
  let serialized;
  try {
    serialized = JSON.stringify(input);
    if (Buffer.byteLength(serialized) > HOOK_INPUT_LIMIT)
      return Promise.reject(new Error('aaplugin Hook failed: INPUT_TOO_LARGE.'));
  } catch {
    return Promise.reject(new Error('aaplugin Hook failed: INPUT_INVALID.'));
  }
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn('node', [handler, platform], {
        cwd: context.cwd,
        env: { ...process.env, PLUGIN_ROOT: context.pluginRoot, PLUGIN_DATA: context.pluginData },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch {
      reject(new Error('aaplugin Hook failed: SPAWN_FAILED.'));
      return;
    }
    let stdout = '';
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let failure;
    let finished = false;
    const stop = code => {
      if (finished) return;
      failure ??= code;
      try { child.kill('SIGKILL'); } catch { /* Still close owned pipes and settle the failure. */ }
      finish(failure);
      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
      child.unref();
    };
    const timer = setTimeout(() => stop('TIMEOUT'), hook.timeout);
    const finish = (code, result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (code) reject(new Error('aaplugin Hook failed: ' + code + '.'));
      else resolve(result);
    };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      if (failure) return;
      stdoutBytes += Buffer.byteLength(chunk);
      if (stdoutBytes > HOOK_OUTPUT_LIMIT) stop('OUTPUT_TOO_LARGE');
      else stdout += chunk;
    });
    child.stderr.on('data', chunk => {
      stderrBytes += Buffer.byteLength(chunk);
      if (stderrBytes > HOOK_OUTPUT_LIMIT) stop('OUTPUT_TOO_LARGE');
    });
    child.on('error', () => finish('SPAWN_FAILED'));
    child.stdin.on('error', () => stop('INPUT_FAILED'));
    child.on('close', code => {
      if (failure || code !== 0) {
        finish(failure || 'HANDLER_FAILED');
        return;
      }
      if (!stdout.trim()) {
        finish(undefined, undefined);
        return;
      }
      try {
        const result = JSON.parse(stdout);
        if (result === null || typeof result !== 'object' || Array.isArray(result))
          throw new Error('invalid');
        finish(undefined, result);
      } catch {
        finish('OUTPUT_INVALID');
      }
    });
    child.stdin.end(serialized);
  });
}
`;
