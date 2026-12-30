// The fallback also stands in for a promise that fails: for a tab, "no answer" and "cannot ask" mean the same.
export function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then(resolve, () => resolve(fallback))
      .finally(() => clearTimeout(timer));
  });
}
