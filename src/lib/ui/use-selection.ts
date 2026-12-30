import { useCallback, useMemo, useState } from 'react';

// The IDs from the anchor to id in the order of `shown`, both ends in. [id] when the anchor is not shown.
export function pickRange(shown: string[], anchor: string | null, id: string): string[] {
  const from = anchor === null ? -1 : shown.indexOf(anchor);
  const to = shown.indexOf(id);
  if (from < 0 || to < 0) return [id];
  return shown.slice(Math.min(from, to), Math.max(from, to) + 1);
}

export interface Selection {
  // The selected bookmarks of the shown list, in its order.
  selected: string[];
  // Can also hold bookmarks that left the shown list, which an undo can bring back.
  ids: ReadonlySet<string>;
  // range: selects every row from the last one that was selected alone, or else from the open one, to this one.
  toggle(id: string, range: boolean): void;
  all(): void;
  clear(): void;
  // These bookmarks left the library. One that a sync brings back is not selected.
  forget(ids: string[]): void;
}

interface Picked {
  ids: ReadonlySet<string>;
  anchor: string | null;
  scope: string;
}

const nothing = (scope: string): Picked => ({ ids: new Set(), anchor: null, scope });

// scope names the list and the search. The selection of one scope does not go to the next.
export function useSelection(shown: string[], scope: string, openId: string | null): Selection {
  const [picked, setPicked] = useState<Picked>(() => nothing(scope));
  const current = picked.scope === scope ? picked : nothing(scope);
  if (current !== picked) setPicked(current);
  const { ids } = current;
  const selected = useMemo(() => shown.filter((id) => ids.has(id)), [shown, ids]);

  const toggle = useCallback(
    (id: string, range: boolean) =>
      setPicked((before) => {
        const from = before.scope === scope ? before : nothing(scope);
        const next = new Set(shown.filter((each) => from.ids.has(each)));
        if (range) {
          const anchor = [from.anchor, openId].find((each) => each !== null && shown.includes(each)) ?? id;
          for (const each of pickRange(shown, anchor, id)) next.add(each);
          return { ids: next, anchor, scope };
        }
        if (!next.delete(id)) next.add(id);
        return { ids: next, anchor: next.size === 0 ? null : id, scope };
      }),
    [shown, scope, openId],
  );
  const all = useCallback(() => setPicked({ ids: new Set(shown), anchor: null, scope }), [shown, scope]);
  const clear = useCallback(() => setPicked(nothing(scope)), [scope]);
  const forget = useCallback(
    (gone: string[]) =>
      setPicked((before) => {
        const next = new Set(before.ids);
        for (const id of gone) next.delete(id);
        return { ...before, ids: next, anchor: before.anchor !== null && gone.includes(before.anchor) ? null : before.anchor };
      }),
    [],
  );

  return { selected, ids, toggle, all, clear, forget };
}
