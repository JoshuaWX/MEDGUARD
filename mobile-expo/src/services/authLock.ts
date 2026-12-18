export type AuthLock = <T>(name: string, acquireTimeout: number, fn: () => Promise<T>) => Promise<T>;

/**
 * Serialize Supabase auth operations without leaking timeout timers.
 * Matches the semantics GoTrue expects: wait for the previous operation on the
 * same lock name; if acquisition times out, reject with isAcquireTimeout.
 */
export function createAuthLock(): AuthLock {
  const tails = new Map<string, Promise<unknown>>();

  return async function lock<T>(name: string, acquireTimeout: number, fn: () => Promise<T>): Promise<T> {
    const previous = tails.get(name) ?? Promise.resolve();
    const previousSettled = previous.catch(() => undefined);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = acquireTimeout >= 0
      ? new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            const error = new Error(`Acquiring auth lock "${name}" timed out`) as Error & { isAcquireTimeout?: boolean };
            error.isAcquireTimeout = true;
            reject(error);
          }, acquireTimeout);
        })
      : null;

    // Reserve the queue position synchronously so back-to-back calls serialize
    // even before the first one starts executing.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const tail = Promise.allSettled([previousSettled, gate]).then(() => undefined);
    tails.set(name, tail);
    tail.finally(() => {
      if (tails.get(name) === tail) tails.delete(name);
    });

    try {
      await (timeout ? Promise.race([previousSettled, timeout]) : previousSettled);
    } catch (error) {
      if (timer) clearTimeout(timer);
      release();
      throw error;
    }
    if (timer) clearTimeout(timer);

    try {
      return await fn();
    } finally {
      release();
    }
  };
}
