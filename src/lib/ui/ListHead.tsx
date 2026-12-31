import type { ReactNode } from 'react';
import { countText } from './organize-text';

interface ListHeadProps {
  title: ReactNode;
  // null while the list is not on the page.
  count: number | null;
  searching: boolean;
  // What can be done with the whole list. In a narrow list these buttons are under the title.
  tools?: ReactNode;
  // The buttons at the right.
  children?: ReactNode;
}

export function ListHead({ title, count, searching, tools, children }: ListHeadProps) {
  return (
    <div className="listhead">
      <div className="listhead__name">
        <h1 className="listhead__title">{title}</h1>
        {count !== null && (
          <span className="listhead__count" aria-hidden={!searching}>
            {searching ? countText(count, true) : count.toLocaleString('en')}
          </span>
        )}
        {count !== null && !searching && <span className="visually-hidden">{countText(count, false)}</span>}
      </div>
      {tools && <div className="listhead__tools">{tools}</div>}
      {children && <div className="listhead__actions">{children}</div>}
    </div>
  );
}
