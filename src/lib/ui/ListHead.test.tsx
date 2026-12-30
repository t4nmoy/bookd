import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ListHead } from './ListHead';

it('names the list and counts it', () => {
  const view = render(
    <ListHead title="Bread" count={2001} searching={false}>
      <button type="button">Remove all</button>
    </ListHead>,
  );
  expect(screen.getByRole('heading', { name: 'Bread' })).toBeTruthy();
  const count = () => view.container.querySelector('.listhead__count')?.textContent;
  // The page shows the bare number. A screen reader says what it counts.
  expect(count()).toBe('2,001');
  expect(screen.getByText('2,001 bookmarks')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Remove all' })).toBeTruthy();
  view.rerender(<ListHead title="Bread" count={12} searching />);
  expect(count()).toBe('12 results');
  expect(screen.getAllByText('12 results')).toHaveLength(1);
});

it('shows no count while the list is not ready', () => {
  const view = render(<ListHead title="All bookmarks" count={null} searching={false} />);
  expect(view.container.textContent).toBe('All bookmarks');
});
