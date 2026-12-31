// A stand-in on this machine for x.com, for X's two media hosts and for the host of the models.
// Chromium sends every host name to it with --host-resolver-rules, so it also sees a request for any other host.
// It holds made-up posts only, and its secrets are random for each test.
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { MODELS, modelPath } from '../../src/lib/embed/model';
import { type XPostKind, makeXPage } from '../../src/lib/x/testing/make-x-page';

const PAGE_SIZE = 20;
const USER_ID = '4242424242';
const FIRST_SORT_INDEX = 1_800_000_000_000_000_000n;

export interface LoggedRequest {
  at: number;
  method: string;
  operation: string;
  // true when the request has no x-client-transaction-id header: the extension sent it, not X's page.
  own: boolean;
  status: number;
}

export interface MediaRequest {
  // Host and path.
  address: string;
  // The size in the query string, when the request names one.
  size: string | null;
  // The names of the headers in the request that say who asks.
  told: string[];
}

export interface ModelRequest {
  // With the query string, when the request has one.
  path: string;
  method: string;
  // The names of the headers in the request that say who asks.
  told: string[];
}

export interface FakeX {
  // Made-up posts 0 to count-1. Post 0 is the newest bookmark. Post n is of kinds[n], or plain.
  setPosts(count: number, kinds?: XPostKind[]): void;
  // Plain posts with these texts. Post 0 is the newest bookmark.
  setTexts(texts: string[]): void;
  // Puts a new post at the top and returns its number.
  addPost(): number;
  // The same with this text.
  addText(text: string): number;
  removePost(n: number): void;
  loggedIn: boolean;
  readonly secrets: { ct0: string; authToken: string; bearer: string };
  readonly log: LoggedRequest[];
  readonly mediaRequests: MediaRequest[];
  // By the name of the file, such as MadeUp1x0. 'words': a picture that says "Raise your prices" and more. 'chart': a bar chart with no words. 'gone': X no longer has it. The others are one pixel.
  readonly pictures: Map<string, PictureKind>;
  // The requests to the host of the models.
  readonly modelRequests: ModelRequest[];
  // true: the host of the models answers every request with status 503.
  modelHostDown: boolean;
  // true: a model file arrives in pieces over about two seconds, as on a slow line.
  slowModel: boolean;
  // The hosts that the browser asked for and that the stand-in does not play.
  readonly strangers: string[];
  ownBookmarks(): LoggedRequest[];
}

export interface RunningFakeX extends FakeX {
  readonly port: number;
  close(): Promise<void>;
}

const MEDIA_HOSTS = ['pbs.twimg.com', 'video.twimg.com'];
const MODEL_HOST = 'huggingface.co';
// The copy that `npm run e2e:model` makes.
const MODEL_DIR = path.resolve(import.meta.dirname, '../../.cache/models');
const MODEL_PATHS = new Map(
  MODELS.flatMap((model) => model.files.map((file) => [`/${modelPath(model, file)}`, path.join(MODEL_DIR, model.repo, file)])),
);
const told = (req: IncomingMessage) => ['cookie', 'referer', 'origin'].filter((name) => name in req.headers);
const ONE_PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const drawn = (name: string) => fs.readFileSync(path.join(import.meta.dirname, name));
const PICTURES = { words: drawn('words.png'), chart: drawn('chart.png') };
type PictureKind = keyof typeof PICTURES | 'gone';

const hex = (bytes: number) => crypto.randomBytes(bytes).toString('hex');

function cookiesOf(req: IncomingMessage): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? '').split('; ')) {
    const at = part.indexOf('=');
    if (at > 0) cookies[part.slice(0, at)] = part.slice(at + 1);
  }
  return cookies;
}

function bookmarksPageHtml(bearer: string, transactionId: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Fake X</title></head>
<body>
<a data-testid="AppTabBar_Profile_Link" href="/madeup_owner">Profile</a>
<button id="add">Bookmark a post</button>
<button id="add-newer">Bookmark a post on the newer X</button>
<button id="remove">Remove the bookmark</button>
<script>
// The real X moves the tab from /i/bookmarks to /i/history.
history.replaceState(null, '', '/i/history');
const cookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(name + '='))?.slice(name.length + 1);
function call(method, address, body) {
  const xhr = new XMLHttpRequest();
  xhr.open(method, address);
  xhr.withCredentials = true;
  xhr.setRequestHeader('authorization', ${JSON.stringify(bearer)});
  xhr.setRequestHeader('x-csrf-token', cookie('ct0'));
  xhr.setRequestHeader('x-twitter-active-user', 'yes');
  xhr.setRequestHeader('x-twitter-auth-type', 'OAuth2Session');
  xhr.setRequestHeader('x-twitter-client-language', 'en');
  xhr.setRequestHeader('x-client-transaction-id', ${JSON.stringify(transactionId)});
  xhr.setRequestHeader('content-type', 'application/json');
  xhr.send(body ?? null);
}
const features = JSON.stringify({ made_up_feature_a: true, made_up_feature_b: false });
const variables = JSON.stringify({ count: ${PAGE_SIZE}, includePromotedContent: true });
call('GET', '/i/api/graphql/FAKEQUERYID0123456789/Bookmarks?variables=' + encodeURIComponent(variables) + '&features=' + encodeURIComponent(features));
document.getElementById('add').onclick = () => call('POST', '/i/api/graphql/FAKECREATEID/CreateBookmark', JSON.stringify({ variables: { tweet_id: '1' }, queryId: 'FAKECREATEID' }));
document.getElementById('add-newer').onclick = () => call('POST', 'https://api.x.com/graphql/FAKEADDID/BookmarkAdd', JSON.stringify({ variables: { tweetId: '1' } }));
document.getElementById('remove').onclick = () => call('POST', '/i/api/graphql/FAKEDELETEID/DeleteBookmark', JSON.stringify({ variables: { tweet_id: '1' }, queryId: 'FAKEDELETEID' }));
</script>
</body></html>`;
}

export async function startFakeX(certDir: string): Promise<RunningFakeX> {
  for (const file of MODEL_PATHS.values()) {
    if (!fs.existsSync(file)) throw new Error(`The copy of the models is not complete (${file}). Run "npm run e2e:model" first.`);
  }
  const secrets = { ct0: `ct0${hex(24)}`, authToken: `auth${hex(20)}`, bearer: `Bearer AAAA${hex(40)}` };
  const transactionId = `txn${hex(30)}`;
  const log: LoggedRequest[] = [];
  const mediaRequests: MediaRequest[] = [];
  const pictures = new Map<string, PictureKind>();
  const modelRequests: ModelRequest[] = [];
  const strangers: string[] = [];
  let modelHostDown = false;
  let slowModel = false;
  // Newest first. A post keeps its rank for its whole life, as a bookmark on X keeps its sort index.
  let posts: { n: number; rank: number; kind?: XPostKind; text?: string }[] = [];
  let loggedIn = true;

  const sendJson = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
    res.end(JSON.stringify(body));
  };

  function bookmarksAnswer(cursor: unknown): unknown {
    const pageIndex = typeof cursor === 'string' ? Number(cursor.replace('page-', '')) : 0;
    const slice = posts.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE);
    // Every page has a bottom cursor. The page after the last post holds only the cursors.
    const page = makeXPage(
      slice.map(({ n, kind, text }) => ({ n, kind, text })),
      `page-${pageIndex + 1}`,
    ) as {
      data: { bookmark_timeline_v2: { timeline: { instructions: { entries: { sortIndex: string }[] }[] } } };
    };
    const { entries } = page.data.bookmark_timeline_v2.timeline.instructions[0]!;
    slice.forEach(({ rank }, i) => {
      entries[i]!.sortIndex = String(FIRST_SORT_INDEX + BigInt(rank));
    });
    return page;
  }

  const server = https.createServer(
    { key: fs.readFileSync(path.join(certDir, 'key.pem')), cert: fs.readFileSync(path.join(certDir, 'cert.pem')) },
    (req, res) => {
      const url = new URL(req.url ?? '/', 'https://x.com');
      const host = String(req.headers.host ?? '').replace(/:\d+$/, '');
      if (MEDIA_HOSTS.includes(host)) {
        mediaRequests.push({ address: host + url.pathname, size: url.searchParams.get('name'), told: told(req) });
        // As on the real host, any page may read a video.
        if (host === 'video.twimg.com') {
          res.writeHead(200, { 'content-type': 'video/mp4', 'access-control-allow-origin': req.headers.origin ?? '*' });
          return res.end('not a real video');
        }
        const picture = pictures.get(path.basename(url.pathname).replace(/\.\w+$/, ''));
        if (picture === 'gone') {
          res.writeHead(404, { 'content-type': 'text/plain' });
          return res.end('not found');
        }
        res.writeHead(200, { 'content-type': 'image/png' });
        return res.end(picture ? PICTURES[picture] : ONE_PIXEL);
      }
      if (host === MODEL_HOST) {
        modelRequests.push({ path: url.pathname + url.search, method: req.method ?? '', told: told(req) });
        const file = MODEL_PATHS.get(url.pathname);
        if (modelHostDown || file === undefined) {
          res.writeHead(modelHostDown ? 503 : 404, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
          return res.end(modelHostDown ? 'down' : 'not found');
        }
        const size = fs.statSync(file).size;
        const headers = {
          'content-type': file.endsWith('.json') ? 'application/json' : 'application/octet-stream',
          'access-control-allow-origin': '*',
        };
        // Transformers.js asks for the first byte of a file to learn its size, as the real host allows.
        if (req.headers.range === 'bytes=0-0') {
          res.writeHead(206, {
            ...headers,
            'content-length': 1,
            'content-range': `bytes 0-0/${size}`,
            'access-control-expose-headers': 'content-range',
          });
          return fs.createReadStream(file, { start: 0, end: 0 }).pipe(res);
        }
        res.writeHead(200, { ...headers, 'content-length': size });
        if (slowModel && file.endsWith('.onnx')) {
          const data = fs.readFileSync(file);
          const piece = Math.ceil(size / 20);
          const sendFrom = (start: number) => {
            if (start >= size) return res.end();
            res.write(data.subarray(start, start + piece));
            setTimeout(() => sendFrom(start + piece), 100);
          };
          return sendFrom(0);
        }
        return fs.createReadStream(file).pipe(res);
      }
      // Only the page of X asks this host. A request of the extension has no transaction ID, so it counts as a stranger.
      const fromPage = req.method === 'OPTIONS' || 'x-client-transaction-id' in req.headers;
      if (host === 'api.x.com' && url.pathname === '/graphql/FAKEADDID/BookmarkAdd' && fromPage) {
        const headers = {
          'access-control-allow-origin': 'https://x.com',
          'access-control-allow-credentials': 'true',
          'access-control-allow-headers': String(req.headers['access-control-request-headers'] ?? ''),
        };
        return sendJson(res, 200, { data: { bookmark_add: 'Done' } }, headers);
      }
      if (host !== 'x.com') {
        strangers.push(host);
        res.writeHead(404, { 'content-type': 'text/plain' });
        return res.end('not found');
      }
      const graphql = /^\/i\/api\/graphql\/[^/]+\/([^/]+)$/.exec(url.pathname);

      if (graphql) {
        const cookies = cookiesOf(req);
        const authentic =
          cookies.auth_token === secrets.authToken &&
          cookies.ct0 === secrets.ct0 &&
          req.headers['x-csrf-token'] === secrets.ct0 &&
          req.headers.authorization === secrets.bearer;
        const entry: LoggedRequest = {
          at: Date.now(),
          method: req.method ?? '',
          operation: graphql[1]!,
          own: !('x-client-transaction-id' in req.headers),
          status: authentic ? 200 : 403,
        };
        log.push(entry);
        if (!authentic) return sendJson(res, 403, { errors: [{ message: 'Could not authenticate you', code: 32 }] });
        if (entry.operation !== 'Bookmarks') return sendJson(res, 200, { data: { tweet_bookmark_put: 'Done' } });
        const variables = JSON.parse(url.searchParams.get('variables') ?? '{}') as { cursor?: unknown };
        return sendJson(res, 200, bookmarksAnswer(variables.cursor), {
          'x-rate-limit-limit': '500',
          'x-rate-limit-remaining': String(500 - log.length),
          'x-rate-limit-reset': String(Math.round(Date.now() / 1000) + 900),
        });
      }

      if (url.pathname === '/i/bookmarks' || url.pathname === '/i/history') {
        if (!loggedIn) {
          res.writeHead(302, { location: '/i/flow/login', 'set-cookie': ['ct0=; Path=/; Max-Age=0', 'twid=; Path=/; Max-Age=0'] });
          return res.end();
        }
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'set-cookie': [
            `ct0=${secrets.ct0}; Path=/; Secure`,
            `twid=u%3D${USER_ID}; Path=/; Secure`,
            `auth_token=${secrets.authToken}; Path=/; Secure; HttpOnly`,
          ],
        });
        return res.end(bookmarksPageHtml(secrets.bearer, transactionId));
      }

      if (url.pathname === '/i/flow/login') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end('<!doctype html><html lang="en"><title>Fake X login</title><body>Log in</body></html>');
      }

      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('not found');
    },
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const add = (text?: string) => {
    const n = Math.max(-1, ...posts.map((post) => post.n)) + 1;
    const rank = Math.max(0, ...posts.map((post) => post.rank)) + 1;
    posts.unshift({ n, rank, text });
    return n;
  };

  return {
    port: (server.address() as AddressInfo).port,
    secrets,
    log,
    mediaRequests,
    pictures,
    modelRequests,
    strangers,
    get modelHostDown() {
      return modelHostDown;
    },
    set modelHostDown(value: boolean) {
      modelHostDown = value;
    },
    get slowModel() {
      return slowModel;
    },
    set slowModel(value: boolean) {
      slowModel = value;
    },
    get loggedIn() {
      return loggedIn;
    },
    set loggedIn(value: boolean) {
      loggedIn = value;
    },
    setPosts(count, kinds = []) {
      posts = Array.from({ length: count }, (_, n) => ({ n, rank: count - n, kind: kinds[n] }));
    },
    setTexts(texts) {
      posts = texts.map((text, n) => ({ n, rank: texts.length - n, text }));
    },
    addPost: () => add(),
    addText: add,
    removePost(n) {
      posts = posts.filter((post) => post.n !== n);
    },
    ownBookmarks: () => log.filter((entry) => entry.own && entry.operation === 'Bookmarks'),
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
