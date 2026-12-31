import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { NameField, useInPlace } from './NameField';

const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' });

function show(initial = '', problemOf?: (name: string) => string | null) {
  const onSave = vi.fn();
  const onClose = vi.fn();
  render(
    <>
      <NameField label="Name" initial={initial} problemOf={problemOf} onSave={onSave} onClose={onClose} />
      <button type="button">elsewhere</button>
    </>,
  );
  return { onSave, onClose };
}

it('starts with the old name selected, and saves the cleaned name on Enter', async () => {
  const t = show('Bread');
  expect(document.activeElement).toBe(field());
  expect(field().maxLength).toBe(40);
  await userEvent.keyboard('  Design   systems {Enter}');
  expect(t.onSave.mock.calls).toEqual([['Design systems']]);
  expect(t.onClose.mock.calls).toEqual([[true]]);
});

it('keeps the old name on Esc', async () => {
  const t = show('Bread');
  await userEvent.keyboard('Rolls{Escape}');
  expect(t.onSave).not.toHaveBeenCalled();
  expect(t.onClose.mock.calls).toEqual([[true]]);
});

it('saves on a click elsewhere', async () => {
  const t = show('Bread');
  await userEvent.keyboard('Rolls');
  await userEvent.click(screen.getByRole('button', { name: 'elsewhere' }));
  expect(t.onSave.mock.calls).toEqual([['Rolls']]);
  await vi.waitFor(() => expect(t.onClose.mock.calls).toEqual([[false]]));
});

it('leaves the page only after the press that ends it, so that the press still hits its button', async () => {
  const t = show('Bread');
  await userEvent.keyboard('Rolls');
  const elsewhere = screen.getByRole('button', { name: 'elsewhere' });
  fireEvent.pointerDown(elsewhere);
  act(() => elsewhere.focus());
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(t.onSave).not.toHaveBeenCalled();
  fireEvent.pointerUp(elsewhere);
  expect(t.onSave.mock.calls).toEqual([['Rolls']]);
  expect(t.onClose).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(t.onClose.mock.calls).toEqual([[false]]));
});

it('saves when the focus goes on with Tab', async () => {
  const t = show('Bread');
  await userEvent.keyboard('Rolls');
  await userEvent.tab();
  expect(t.onSave.mock.calls).toEqual([['Rolls']]);
  expect(t.onClose.mock.calls).toEqual([[false]]);
});

it.each(['Bread{Enter}', '   {Enter}'])('saves nothing for the old name or an empty one: %s', async (keys) => {
  const t = show('Bread');
  await userEvent.keyboard(keys);
  expect(t.onSave).not.toHaveBeenCalled();
  expect(t.onClose).toHaveBeenCalledTimes(1);
});

it('says why a name is not taken until the name changes, and stays open', async () => {
  const t = show('Bread', (name) => (name === 'Pasta' ? 'Another tag has this name.' : null));
  await userEvent.keyboard('Pasta{Enter}');
  expect(screen.getByRole('alert').textContent).toBe('Another tag has this name.');
  expect(field().getAttribute('aria-invalid')).toBe('true');
  expect(t.onClose).not.toHaveBeenCalled();
  await userEvent.keyboard('s');
  expect(screen.queryByRole('alert')).toBeNull();
  await userEvent.keyboard('{Backspace}');
  await userEvent.click(screen.getByRole('button', { name: 'elsewhere' }));
  await vi.waitFor(() => expect(t.onClose.mock.calls).toEqual([[false]]));
  expect(t.onSave).not.toHaveBeenCalled();
});

it('stays open when the user goes to another window, and while an input method writes', () => {
  const t = show('Bread');
  fireEvent.blur(field());
  fireEvent.keyDown(field(), { key: 'Enter', isComposing: true });
  expect(t.onClose).not.toHaveBeenCalled();
});

it('gives the focus back to the name after a key alone', async () => {
  function Probe() {
    const { turn, opener, start, stop } = useInPlace();
    return turn > 0 ? (
      <NameField label="Name" initial="Bread" onSave={() => {}} onClose={stop} />
    ) : (
      <button type="button" ref={opener} onClick={start}>
        Bread
      </button>
    );
  }
  render(
    <>
      <Probe />
      <button type="button">elsewhere</button>
    </>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Bread' }));
  await userEvent.keyboard('{Escape}');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Bread' }));
  await userEvent.click(screen.getByRole('button', { name: 'Bread' }));
  await userEvent.click(screen.getByRole('button', { name: 'elsewhere' }));
  await screen.findByRole('button', { name: 'Bread' });
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'elsewhere' }));
});

it('a second press on the button gives a new field', async () => {
  const onSave = vi.fn();
  function Probe() {
    const { turn, opener, start, stop } = useInPlace();
    return (
      <>
        <button type="button" ref={opener} onClick={start}>
          +
        </button>
        {turn > 0 && <NameField key={turn} label="Name" onSave={onSave} onClose={stop} />}
      </>
    );
  }
  render(<Probe />);
  await userEvent.click(screen.getByRole('button', { name: '+' }));
  await userEvent.keyboard('Bread');
  await userEvent.click(screen.getByRole('button', { name: '+' }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(onSave.mock.calls).toEqual([['Bread']]);
  expect(field().value).toBe('');
  expect(document.activeElement).toBe(field());
});
