import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { useShortcuts } from './use-shortcuts';

function setup(extra?: React.ReactNode) {
  const on = {
    search: vi.fn(),
    move: vi.fn(),
    moveSideways: vi.fn(),
    tags: vi.fn(),
    select: vi.fn(),
    openOnX: vi.fn(),
    sidebar: vi.fn(),
    help: vi.fn(),
    escape: vi.fn(),
    undo: vi.fn(),
  };
  function Page() {
    useShortcuts(on);
    return (
      <>
        <textarea aria-label="Note" />
        <input type="checkbox" aria-label="Pick" />
        <div className="panel" tabIndex={-1} data-testid="post" />
        {extra}
      </>
    );
  }
  render(<Page />);
  const calls = () =>
    Object.fromEntries(Object.entries(on).flatMap(([name, spy]) => (spy.mock.calls.length > 0 ? [[name, spy.mock.calls]] : [])));
  return { on, calls };
}

it('each key does its job', async () => {
  const t = setup();
  await userEvent.keyboard('/jk{ArrowDown}{ArrowUp}txo[[?{Escape}');
  expect(t.calls()).toEqual({
    search: [[]],
    move: [[1], [-1], [1], [-1]],
    tags: [[]],
    select: [[]],
    openOnX: [[]],
    sidebar: [[]],
    help: [[]],
    escape: [[]],
  });
});

it('a key that the user types in a field is a letter and nothing else', async () => {
  const t = setup();
  await userEvent.type(screen.getByLabelText('Note'), '/jktxo[[?{ArrowDown}{Escape}');
  expect(t.calls()).toEqual({});
  expect(screen.getByLabelText<HTMLTextAreaElement>('Note').value).toBe('/jktxo[?');
});

it('works while a checkbox has the focus', async () => {
  const t = setup();
  screen.getByLabelText('Pick').focus();
  await userEvent.keyboard('j');
  expect(t.on.move).toHaveBeenCalledWith(1);
});

it('does nothing with Cmd, Ctrl or Alt, except undo', async () => {
  const t = setup();
  await userEvent.keyboard('{Control>}jtxo{/Control}{Alt>}j{/Alt}{Meta>}k{/Meta}');
  expect(t.calls()).toEqual({});
  await userEvent.keyboard('{Control>}z{/Control}{Meta>}z{/Meta}');
  expect(t.on.undo).toHaveBeenCalledTimes(2);
  await userEvent.keyboard('{Meta>}{Shift>}z{/Shift}{/Meta}');
  expect(t.on.undo).toHaveBeenCalledTimes(2);
});

it.each(['menu', 'dialog', 'alertdialog'])('does nothing while a %s is open', async (role) => {
  const t = setup(<div role={role} />);
  await userEvent.keyboard('/jt[[?{Escape}');
  expect(t.calls()).toEqual({});
});

it('works while a menu that the user closed goes away', async () => {
  const t = setup(<div role="menu" data-closed="" />);
  await userEvent.keyboard('/');
  expect(t.on.search).toHaveBeenCalledOnce();
});

it('works while the field of a menu that goes away still has the focus', async () => {
  const t = setup(
    <div role="dialog" data-closed="">
      <input aria-label="Find a tag" />
    </div>,
  );
  screen.getByRole('textbox', { name: 'Find a tag' }).focus();
  await userEvent.keyboard('/');
  expect(t.on.search).toHaveBeenCalledOnce();
});

it('the left and right arrows go through the pictures, and move a border that has the focus', async () => {
  const t = setup(<div role="separator" tabIndex={0} />);
  await userEvent.keyboard('{ArrowRight}{ArrowLeft}');
  expect(t.calls()).toEqual({ moveSideways: [[1], [-1]] });
  screen.getByRole('separator').focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(t.on.moveSideways).toHaveBeenCalledTimes(2);
});

it('the left and right arrows go through the pictures from the post and from a menu button too', async () => {
  const t = setup(<button aria-haspopup="menu">Tag</button>);
  screen.getByTestId('post').focus();
  await userEvent.keyboard('{ArrowRight}');
  screen.getByRole('button').focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(t.on.moveSideways).toHaveBeenCalledTimes(2);
});

it('the up and down arrows scroll the post or open a menu when these have the focus', async () => {
  const t = setup(<button aria-haspopup="menu">Tag</button>);
  screen.getByTestId('post').focus();
  await userEvent.keyboard('{ArrowDown}');
  screen.getByRole('button').focus();
  await userEvent.keyboard('{ArrowDown}');
  expect(t.calls()).toEqual({});
  await userEvent.keyboard('j');
  expect(t.on.move).toHaveBeenCalledWith(1);
});
