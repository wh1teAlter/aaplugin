/** 等待全部已启动任务结束，失败顺序只取决于输入槽位。 */
export async function joinAll<const T extends readonly unknown[]>(tasks: T): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  const results = await Promise.allSettled(tasks);
  const failures = results.filter(result => result.status === 'rejected');
  if (failures.length > 0)
    throw new AggregateError(failures.map(result => result.reason), 'Managed operations failed.');
  return results.map(result => (result as PromiseFulfilledResult<unknown>).value) as { -readonly [K in keyof T]: Awaited<T[K]> };
}

/**
 * 一个 Integration 回调独占其 SDK 服务授权和在途操作。
 * 回调结束后不再接受工作；已经发起的操作全部结束后才交回 Core。
 * 此边界不尝试终止任意同进程 JavaScript。
 */
export async function invokeIntegration<C extends object, T>(context: C, action: (context: C) => T | PromiseLike<T>): Promise<T> {
  let accepting = true;
  const operations: Promise<PromiseSettledResult<unknown>>[] = [];
  const scoped = { ...context } as Record<string, unknown>;
  for (const name of ['sources', 'modules', 'compiler', 'assets', 'diagnostics']) {
    const service = scoped[name];
    if (service === undefined || service === null)
      continue;
    scoped[name] = Object.freeze(Object.fromEntries(Object.entries(service).map(([key, value]) => [key,
      typeof value !== 'function'
        ? value
        : (...args: unknown[]) => {
            if (!accepting) {
              const error = new Error('Integration context is no longer active.');
              if (name === 'diagnostics') throw error;
              return Promise.reject(error);
            }
            const result: unknown = Reflect.apply(value, service, args);
            if (result instanceof Promise) {
              operations.push(result.then(
                value => ({ status: 'fulfilled' as const, value }),
                reason => ({ status: 'rejected' as const, reason }),
              ));
            }
            return result;
          },
    ])));
  }
  let value: T | undefined;
  const failures: unknown[] = [];
  try {
    const returned = action(Object.freeze(scoped) as C);
    /** 同步返回必须在当前调用栈撤销授权，不能让 await 额外开放一个微任务窗口。 */
    value = returned !== null && (typeof returned === 'object' || typeof returned === 'function')
      && typeof Reflect.get(returned, 'then') === 'function'
      ? await returned
      : returned as T;
  } catch (error) {
    failures.push(error);
  } finally {
    accepting = false;
  }
  for (const result of await Promise.all(operations)) {
    if (result.status === 'rejected')
      failures.push(result.reason);
  }
  if (failures.length > 0)
    throw new AggregateError(failures, 'Integration callback or managed operation failed.');
  return value as T;
}
