import { expect, it } from 'vitest';
import { readAccount } from './account';

function page(html: string): Document {
  const doc = document.implementation.createHTMLDocument('x');
  doc.body.innerHTML = html;
  return doc;
}

it('reads the user ID from the cookie and the handle from the profile link', () => {
  const doc = page('<a data-testid="AppTabBar_Profile_Link" href="/madeup_owner">Profile</a>');
  expect(readAccount('lang=en; ct0=abc; twid=u%3D4242', doc)).toEqual({ userId: '4242', handle: 'madeup_owner' });
  expect(readAccount('ct0=abc; twid=u%3D4242', page(''))).toEqual({ userId: '4242', handle: '' });
});

it('gives nothing when the user is logged out', () => {
  expect(readAccount('lang=en', page(''))).toBeNull();
  expect(readAccount('twid=u%3D4242', page(''))).toBeNull();
  expect(readAccount('ct0=abc; twid=garbage', page(''))).toBeNull();
});
