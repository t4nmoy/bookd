import type { Tag } from '@/lib/model';

export function Ribbon({ tag }: { tag: Tag }) {
  return <span className="ribbon" data-color={tag.color ?? 0} aria-hidden="true" />;
}
