// How many colours styles/tokens.css has: [data-color].
export const TAG_COLORS = 10;

export function freeColor(tags: { color?: number }[]): number {
  const used = new Array<number>(TAG_COLORS).fill(0);
  for (const { color } of tags) if (color !== undefined && color in used) used[color]!++;
  return used.indexOf(Math.min(...used));
}
