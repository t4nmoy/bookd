import { countText } from './organise-text';

export const DRAG_TYPE = 'application/x-bookd-bookmarks';

export function carry(transfer: DataTransfer, bookmarkIds: string[]): void {
  transfer.setData(DRAG_TYPE, JSON.stringify(bookmarkIds));
  // A drop on a tag moves the bookmarks or adds the tag: the tag in the sidebar says which.
  transfer.effectAllowed = 'copyMove';
}

// A small sign under the pointer. The browser would show the whole row, which hides the tags.
export function showCarried(transfer: DataTransfer, count: number): void {
  const picture = document.createElement('div');
  picture.className = 'dragged';
  const sign = document.createElement('span');
  sign.textContent = countText(count, false);
  picture.append(sign);
  document.body.append(picture);
  transfer.setDragImage(picture, 0, 0);
  // The browser copies the picture right after the event of the drag.
  setTimeout(() => picture.remove());
}

// Before the drop, a page can read the types of a drag and not its data.
export function carries(transfer: DataTransfer): boolean {
  return Array.from(transfer.types).includes(DRAG_TYPE);
}

// [] for a drag that is not of bookmarks. Another page can start a drag with this type, so the data is checked.
export function carried(transfer: DataTransfer): string[] {
  try {
    const ids: unknown = JSON.parse(transfer.getData(DRAG_TYPE));
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
