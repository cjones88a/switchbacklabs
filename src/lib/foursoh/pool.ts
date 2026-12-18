/** Run async work with a fixed number of in-flight tasks. A finished task hands its slot to the next waiter. */
export function createLimiter(limit: number) {
  const slots = Math.max(1, Math.floor(limit) || 1);
  let active = 0;
  const waiters: Array<() => void> = [];

  function release() {
    const next = waiters.shift();
    if (next) {
      next();
      return;
    }
    active -= 1;
  }

  return function limitRun<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        task().then(resolve, reject).finally(release);
      };
      if (active < slots) {
        active += 1;
        start();
        return;
      }
      waiters.push(start);
    });
  };
}

/** Map items with at most `limit` calls in flight. Results stay in input order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  const run = createLimiter(limit);
  await Promise.all(
    items.map((item, index) =>
      run(async () => {
        results[index] = await fn(item, index);
      })
    )
  );
  return results;
}
