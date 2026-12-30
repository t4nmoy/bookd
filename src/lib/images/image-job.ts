import type { Job } from '@/lib/model';

// Reads the pictures of a bookmark, and takes away what is saved of pictures that it no longer has.
export function imageJob(bookmarkId: string, order: string): Job {
  return { id: `image:${bookmarkId}`, bookmarkId, type: 'image', state: 'pending', attempts: 0, lastError: null, order };
}
