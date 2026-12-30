// Node also loads this file outside Vite (tools/), so its imports are relative and end in .ts.
import type { TagLimits } from './limits.ts';
import { dot, unit } from './vectors.ts';

// What a tag has learned from its bookmarks.
export interface TagCentre {
  tagId: string;
  centre: Float32Array;
  // A bookmark gets the tag by itself when it is this close to the centre.
  limit: number;
}

export type AutoLimits = Pick<TagLimits, 'floor' | 'ownShare' | 'minTagged'>;

// members: the vectors of the bookmarks of one tag, with the average of the library taken away.
// null: the tag has too few bookmarks to learn from.
export function tagCentre(tagId: string, members: Float32Array[], limits: AutoLimits): TagCentre | null {
  if (members.length < limits.minTagged || members.length === 0) return null;
  const sum = new Float32Array(members[0]!.length);
  for (const member of members) for (let i = 0; i < sum.length; i += 1) sum[i]! += member[i]!;
  // How close each bookmark of the tag is to the centre of the others.
  const own = members.map((member) => dot(member, unit(sum.map((x, i) => x - member[i]!)))).sort((a, b) => a - b);
  const typical = own[Math.min(own.length - 1, Math.floor(own.length * limits.ownShare))]!;
  return { tagId, centre: unit(sum), limit: Math.max(limits.floor, typical) };
}

// The tags for one vector (average taken away), the nearest first, `most` at most.
export function tagsFor(vector: Float32Array, centres: TagCentre[], most: number): string[] {
  const size = vector.length;
  const fits: { tagId: string; closeness: number }[] = [];
  for (const { tagId, centre, limit } of centres) {
    // Written out: a call for each centre is much slower.
    let closeness = 0;
    for (let i = 0; i < size; i += 1) closeness += vector[i]! * centre[i]!;
    if (closeness >= limit) fits.push({ tagId, closeness });
  }
  return fits
    .sort((a, b) => b.closeness - a.closeness || a.tagId.localeCompare(b.tagId))
    .slice(0, most)
    .map((fit) => fit.tagId);
}
