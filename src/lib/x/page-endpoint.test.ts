import { expect, it } from 'vitest';
import { fetchPageEndpoint, readPageEndpoint } from './page-endpoint';

const TOKEN = '<script>fetch(a,{headers:Object.assign({"Authorization":"Bearer AAAA%3Dtoken","x-twitter-active-user":"yes"})})</script>';
const query = (variables: string) =>
  `<script>$R[9]={bookmarksQuery:$R[10]={id:"Q_1-a",name:"BookmarkTimeline",variables:$R[11]={${variables}},fetchKey:void 0}}</script>`;
const HTML = TOKEN + query('count:20,cursor:null,__relay_a:!0,__relay_b:!1');

it("reads the request of X's bookmarks page", () => {
  const endpoint = readPageEndpoint(HTML)!;
  expect(endpoint).toMatchObject({
    queryId: 'Q_1-a',
    operation: 'BookmarkTimeline',
    features: '',
    fieldToggles: '',
    bearer: 'Bearer AAAA%3Dtoken',
  });
  expect(JSON.parse(endpoint.variables)).toEqual({ count: 20, cursor: null, __relay_a: true, __relay_b: false });
});

it('gives null when a part is missing or cannot be read', () => {
  expect(readPageEndpoint(TOKEN)).toBeNull();
  expect(readPageEndpoint(query('count:20'))).toBeNull();
  expect(readPageEndpoint(TOKEN + query('count:20,odd:new Date(1)'))).toBeNull();
});

it('does not take a token or a request from the text of a post', () => {
  const post = JSON.stringify({
    full_text: 'Bearer stolen',
    more: 'x "Authorization":"Bearer stolen" id:"BAD",name:"BookmarkTimeline",variables:{count:1}',
  });
  expect(readPageEndpoint(post + HTML)).toEqual(readPageEndpoint(HTML));
  expect(readPageEndpoint(post)).toBeNull();
});

it('gives null when X does not answer', async () => {
  const answer = (response: Promise<Response>) => fetchPageEndpoint(async () => response);
  expect(await answer(Promise.resolve(new Response(HTML)))).toEqual(readPageEndpoint(HTML));
  expect(await answer(Promise.resolve(new Response(HTML, { status: 500 })))).toBeNull();
  expect(await answer(Promise.reject(new TypeError('offline')))).toBeNull();
});
