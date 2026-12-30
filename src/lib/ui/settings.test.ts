import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { applyTheme, followTheme, searchInItem, sidebarItem, themeItem } from './settings';

beforeEach(() => fakeBrowser.reset());
afterEach(() => document.documentElement.removeAttribute('style'));

const scheme = () => document.documentElement.style.colorScheme;

it('a chosen theme sets the colour scheme of the page, and "system" allows both', () => {
  applyTheme('dark');
  expect(scheme()).toBe('dark');
  applyTheme('light');
  expect(scheme()).toBe('light');
  applyTheme('system');
  expect(scheme()).toBe('light dark');
});

it('starts with the saved theme and follows a change', async () => {
  await themeItem.setValue('dark');
  const stop = await followTheme();
  expect(scheme()).toBe('dark');
  await themeItem.setValue('light');
  await vi.waitFor(() => expect(scheme()).toBe('light'));
  stop();
});

it('starts on "system" with the sidebar open', async () => {
  expect(await themeItem.getValue()).toBe('system');
  expect(await sidebarItem.getValue()).toBe('open');
});

it('searches in everything at the start that needs no further download', async () => {
  expect(await searchInItem.getValue()).toEqual({ postWords: true, pictureText: true, meaning: true, pictureMeaning: false });
});
