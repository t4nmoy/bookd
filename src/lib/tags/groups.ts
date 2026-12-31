// Node also loads this file outside Vite (tools/), so its imports are relative and end in .ts.
import type { TagLimits } from './limits.ts';
import { centerOf, dot } from './vectors.ts';

export type GroupLimits = Pick<TagLimits, 'start' | 'merge' | 'join' | 'rounds' | 'minGroup'>;

// The work between two pauses, counted in products of two vectors.
const PAUSE_EVERY = 20_000;

// Each vector with the vectors that are at `start` or more from it. A seed is a vector with many of them.
function seedGroups(near: number[][], minGroup: number): number[][] {
  const seeds = [...near.keys()].filter((i) => near[i]!.length >= minGroup).sort((a, b) => near[b]!.length - near[a]!.length || a - b);
  const taken = new Uint8Array(near.length);
  const groups: number[][] = [];
  for (const seed of seeds) {
    if (taken[seed]) continue;
    const free = near[seed]!.filter((i) => !taken[i]);
    if (free.length < minGroup) continue;
    for (const i of free) taken[i] = 1;
    groups.push(free);
  }
  return groups;
}

// Two groups whose centers are at `merge` or more become one, the first such pair first, until no pair is left.
function mergeGroups(groups: number[][], vectors: Float32Array[], merge: number): number[][] {
  const members = groups.map((group) => [...group]);
  const centers = members.map((group) => centerOf(group.map((i) => vectors[i]!)));
  const alive = members.map(() => true);
  const close = members.map((_, a) => members.map((__, b) => (b > a ? dot(centers[a]!, centers[b]!) : 0)));
  for (;;) {
    let pair: [number, number] | null = null;
    for (let a = 0; a < members.length && pair === null; a += 1) {
      if (!alive[a]) continue;
      for (let b = a + 1; b < members.length; b += 1) {
        if (alive[b] && close[a]![b]! >= merge) {
          pair = [a, b];
          break;
        }
      }
    }
    if (pair === null) break;
    const [a, b] = pair;
    members[a]!.push(...members[b]!);
    alive[b] = false;
    centers[a] = centerOf(members[a]!.map((i) => vectors[i]!));
    for (let other = 0; other < members.length; other += 1) {
      if (!alive[other] || other === a) continue;
      const value = dot(centers[a]!, centers[other]!);
      if (other < a) close[other]![a] = value;
      else close[a]![other] = value;
    }
  }
  return members.filter((_, i) => alive[i]);
}

// The vectors after `a` that are at `start` or more from it. The products are written out here: a call for each pair is much slower.
function nearAfter(vectors: Float32Array[], a: number, start: number): number[] {
  const mine = vectors[a]!;
  const size = mine.length;
  const found: number[] = [];
  for (let b = a + 1; b < vectors.length; b += 1) {
    const other = vectors[b]!;
    let sum = 0;
    for (let i = 0; i < size; i += 1) sum += mine[i]! * other[i]!;
    if (sum >= start) found.push(b);
  }
  return found;
}

// The center that is nearest to the vector, when it is at `join` or more: its place in `centers`, else -1.
function nearestCenter(vector: Float32Array, centers: Float32Array[], join: number): number {
  const size = vector.length;
  let best = -1;
  let at = -1;
  for (let group = 0; group < centers.length; group += 1) {
    const center = centers[group]!;
    let sum = 0;
    for (let i = 0; i < size; i += 1) sum += vector[i]! * center[i]!;
    if (sum > best) {
      best = sum;
      at = group;
    }
  }
  return best >= join ? at : -1;
}

// vectors: with the average of the library taken away, of length 1.
// Gives lists of indexes: the largest group first; in a group, the vector nearest to its center first.
export async function groupVectors(vectors: Float32Array[], limits: GroupLimits, pause: () => Promise<void>): Promise<number[][]> {
  const count = vectors.length;
  let products = 0;
  const worked = async (more: number) => {
    products += more;
    if (products < PAUSE_EVERY) return;
    products = 0;
    await pause();
  };

  // No table of all pairs: only the lists.
  const near: number[][] = vectors.map((_, i) => [i]);
  for (let a = 0; a < count; a += 1) {
    for (const b of nearAfter(vectors, a, limits.start)) {
      near[a]!.push(b);
      near[b]!.push(a);
    }
    await worked(count - a - 1);
  }

  let groups = seedGroups(near, limits.minGroup);
  for (let round = 0; round < limits.rounds && groups.length > 0; round += 1) {
    groups = mergeGroups(groups, vectors, limits.merge);
    const centers = groups.map((group) => centerOf(group.map((i) => vectors[i]!)));
    const next: number[][] = groups.map(() => []);
    for (let i = 0; i < count; i += 1) {
      const at = nearestCenter(vectors[i]!, centers, limits.join);
      if (at >= 0) next[at]!.push(i);
      await worked(centers.length);
    }
    groups = next.filter((group) => group.length >= limits.minGroup);
  }

  return groups
    .map((group) => {
      const center = centerOf(group.map((i) => vectors[i]!));
      const closeness = new Map(group.map((i) => [i, dot(vectors[i]!, center)]));
      return [...group].sort((a, b) => closeness.get(b)! - closeness.get(a)! || a - b);
    })
    .sort((a, b) => b.length - a.length);
}
