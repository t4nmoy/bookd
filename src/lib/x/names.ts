// Every value in this file was seen on the real X.
// The request of X's older page. The newer page has the first bookmarks in its HTML and asks for more with the other one.
export const BOOKMARKS_OPERATION = 'Bookmarks';
export const TIMELINE_OPERATION = 'BookmarkTimeline';
// The question mark ends the name, so a request with a longer name does not match.
export const BOOKMARKS_PATTERN = `https://x.com/i/api/graphql/*/${BOOKMARKS_OPERATION}?*`;
// Adding a bookmark on X's older page and on the newer one. The names keep every other request to api.x.com away from the extension.
export const ADD_BOOKMARK_PATTERNS = ['https://x.com/i/api/graphql/*/CreateBookmark*', 'https://api.x.com/graphql/*/BookmarkAdd*'];
export const ADD_BOOKMARK_ADDRESS =
  /^https:\/\/(?:x\.com\/i\/api\/graphql\/[\w-]+\/CreateBookmark|api\.x\.com\/graphql\/[\w-]+\/BookmarkAdd)(?:\?|$)/;
// X moves the tab on to /i/history. This address still works, and it is the older one.
export const BOOKMARKS_PAGE_URL = 'https://x.com/i/bookmarks';
export const BOOKMARKS_DATA_URL = 'https://x.com/i/history';
