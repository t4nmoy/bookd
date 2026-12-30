import { useEffect, useState } from 'react';

interface StoredItem<T> {
  getValue(): Promise<T>;
  watch(callback: (value: T) => void): () => void;
}

export function useStoredItem<T>(item: StoredItem<T>): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let current = true;
    let changed = false;
    const unwatch = item.watch((next) => {
      changed = true;
      setValue(() => next);
    });
    void item.getValue().then((first) => {
      // A change that arrived during the first read is newer than what the read returns.
      if (current && !changed) setValue(() => first);
    });
    return () => {
      current = false;
      unwatch();
    };
  }, [item]);
  return value;
}
