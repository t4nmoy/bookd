// On a Mac, a click with Ctrl is a right click.
const COMMAND = navigator.userAgent.includes('Mac') ? '⌘' : 'Ctrl';

export const SHORTCUTS: { keys: string[]; does: string }[] = [
  { keys: ['/'], does: 'Search' },
  { keys: ['↑', '↓'], does: 'Previous or next post' },
  { keys: ['←', '→'], does: 'Previous or next picture in "Media"' },
  { keys: ['t'], does: 'Tag the open post' },
  { keys: ['x'], does: 'Select the open post' },
  { keys: [`${COMMAND} + click`], does: 'Select a post' },
  { keys: ['Shift + click'], does: 'Select all posts up to this one' },
  { keys: ['o'], does: 'Open the post on X' },
  { keys: ['['], does: 'Collapse or open the sidebar' },
  { keys: ['Esc'], does: 'Clear the selection, close the post, leave a group, or clear the search' },
  { keys: ['Shift + ?'], does: 'Show all shortcuts' },
];

// The ones that help a user who has no post open yet.
export const MAIN_SHORTCUTS = SHORTCUTS.filter(({ keys }) => ['/', '↑', 't', 'Shift + ?'].includes(keys[0]!));
