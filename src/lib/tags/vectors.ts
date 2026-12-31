// Node also loads this file outside Vite (tools/), so it imports nothing.

export function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i]! * b[i]!;
  return sum;
}

// The same direction with the length 1. A vector of zeros stays as it is.
export function unit(vector: Float32Array): Float32Array {
  const length = Math.sqrt(dot(vector, vector));
  return length === 0 ? vector.slice() : vector.map((x) => x / length);
}

function sumOf(vectors: Float32Array[]): Float32Array {
  const sum = new Float32Array(vectors[0]?.length ?? 0);
  for (const vector of vectors) for (let i = 0; i < sum.length; i += 1) sum[i]! += vector[i]!;
  return sum;
}

// The direction in the middle of the vectors.
export function centerOf(vectors: Float32Array[]): Float32Array {
  return unit(sumOf(vectors));
}

export function averageOf(vectors: Float32Array[]): Float32Array {
  return sumOf(vectors).map((x) => x / vectors.length);
}

// What a vector has that the average does not. Texts of one model share a large part, which says nothing about a subject.
export function centered(vector: Float32Array, average: Float32Array): Float32Array {
  return unit(vector.map((x, i) => x - average[i]!));
}
