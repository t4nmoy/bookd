# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Bookd is a Chrome extension (Manifest V3) that searches and organizes a user's X (Twitter) bookmarks. Everything runs on the user's machine: the bookmarks live in IndexedDB, and the text model runs in the browser. The stack is WXT, React, TypeScript, Dexie, MiniSearch, Transformers.js, tesseract.js for the text in pictures, Base UI for menus and dialogs, and Lucide for icons.

The code says "proposal"; the page says "suggested tag". A proposal has short tags: one for its whole group, and further ones for the bookmarks that say a word. Some types already name parts that do not exist yet (`JobType` `'link' | 'duplicates'`, the `foldedUnder` field of a bookmark, the `MatchReason` `'in the linked page'`). Only `text` and `image` jobs are made and read.

The design document, the decision log and the measurement results are not in this repository. On the owner's machine they are in `../claude-docs/bookd/docs/`.

## Commands

Use Node 24. `tools/` and `e2e/get-model.ts` are TypeScript files that plain `node` runs.

```bash
npm install            # postinstall runs `wxt prepare`, which writes .wxt/ (tsconfig.json extends it)
npm run build          # the extension, in .output/chrome-mv3 (load it unpacked in Chrome)
npm run compile        # type check (tsc --noEmit)
npm run lint           # ESLint, with the rules that know types
npm run format         # Prettier, on everything except Markdown
npm test               # unit tests (Vitest, happy-dom, fake-indexeddb)
npm run e2e            # builds into .cache/e2e-build, then the browser tests (Playwright, one worker, about 8 minutes)
npm run tune:floor     # measures the limits of search by meaning on made-up posts
npm run tune:tags      # measures the limits of tag proposals and automatic tags on made-up posts
```

One test:

```bash
npx vitest run src/lib/search/floor.test.ts     # one file
npx vitest run -t "part of the test name"       # by name
npm run e2e -- e2e/meaning.spec.ts              # one browser test file
npm run e2e -- -g "part of the test name"       # by name
```

The browser tests need two things once: `npm run e2e:browser` (Playwright's Chromium, into `.cache/ms-playwright`) and `npm run e2e:model` (the two models, 266 MB from Hugging Face, into `.cache/models/`). `tools/meaning-floor.ts` and `tools/tag-limits.ts` read the same copy of the text model.

- Run the browser tests through `npm run e2e`. They load `.cache/e2e-build/chrome-mv3`, which only that command builds, so a bare `playwright test` runs an old build. It also looks for the browser in another folder.
- Only `npm run build` and `npm run zip` write `.output/chrome-mv3`. A Chrome that has loaded that folder reads its files again at any time, so a test run must not change it. A build with a new database version moves that Chrome's library to the new version.
- After `npm run build`, reload the extension on `chrome://extensions`. The offscreen document of the build before stays alive while a dashboard is open, and a dashboard that is loaded again is of the new build.
- Run `npm run format` and `npm run lint` before you hand over a change. A warning fails the lint too. A rule that has to be off for one line gets its reason after `--` in the same comment.
- `npm run compile` and `npm run lint` cover `e2e/` and `tools/` too. `npm run e2e` does not look at the types.
- The unit tests "searches 5,000 bookmarks in less than 300 ms" and "scans 20,000 texts in under 300 ms" measure wall-clock time. On a busy machine they can fail by themselves: run them again before you look for a cause. So can "a scroll up keeps the rows on the screen in their places" of `e2e/list.spec.ts`, which gives the list two frames to put its rows in place.

## Where the details are

Each folder below has a `CLAUDE.md` of its own. It loads when you open a file of that folder. A search or a script that changes files may not load it: read it yourself first.

| Folder | Its file is about |
|---|---|
| `src/lib/ui/` | The parts of the page, styles and themes, menus and dialogs, rows and their selection, names and hints, keys, the pages "Media" and "Suggested tags", tests of the page |
| `src/lib/db/` | Stores, transactions, queries with many IDs, "With notes", the colors of tags, undo |
| `src/lib/backup/` | What an export holds, and what an import adds |
| `src/lib/tags/` | Proposals, automatic tags, a split, and their limits |
| `src/lib/search/` | Search by words and by meaning, their limits and merge, the place of a match |
| `src/lib/images/` | The text in pictures |
| `src/lib/embed/` | The two models, and "What pictures show" |
| `src/lib/media/` | The files of pictures and videos, and their download |
| `src/lib/indexer/` | Which of these files belongs to which of its own |
| `e2e/` | The stand-in for X, and the posts of the tests |

A new rule goes into the file of the folder whose code it is about. It goes into this file only when every task needs it, or when a miss does damage that no test shows.

## Architecture

The extension has four parts. Each entrypoint in `src/entrypoints/` is thin wiring; the logic is in `src/lib/`.

| Part | Entrypoint | Logic | Job |
|---|---|---|---|
| Service worker | `background.ts` | `lib/background/`, `lib/sync/`, `lib/x/parse.ts`, `lib/x/request.ts` | Learns X's Bookmarks endpoint, runs the sync, opens the offscreen document and the dashboard |
| Content script on x.com | `x.content.ts` | `lib/x/fetch-page.ts`, `lib/x/page-endpoint.ts`, `lib/x/account.ts` | Sends the requests to X from X's own page, reads the endpoint and which account is logged in |
| Offscreen document | `offscreen/` | `lib/indexer/`, `lib/embed/`, `lib/images/`, `lib/tags/` | Holds the text model and the model that sees pictures, each in a worker, makes vectors, reads the text in pictures and makes their small copies, answers a search by meaning, groups bookmarks for proposals and chooses the tags of a group, adds automatic tags |
| Dashboard page | `dashboard/` | `lib/ui/`, `lib/search/`, `lib/media/`, `lib/backup/` | The React interface. Searches by words itself. Writes what the user does: tags, notes, removals, what the user does with a proposal, and an import |

### How the parts talk

- **Messages.** `lib/sync/messages.ts` has the messages to the service worker (`ToBackground`) and to an X tab (`ToXTab`). `lib/indexer/messages.ts` has the message that wakes the offscreen document and the messages of the port `bookd-index` between a dashboard and the offscreen document.
- **A new kind of request on the port** needs a higher `PROTOCOL` (`lib/indexer/messages.ts`). The offscreen document says the number in its state, and the dashboard sends a request that the first build did not have only to a document that says the number (`KNOWN_SINCE`, and `knows` in `lib/ui/index-client.ts`). The offscreen document does no work for a request that it does not know. The first build took every such request for "Tag the untagged".
- **Storage items** (`wxt/utils/storage`). The service worker writes `local:syncStatus` and `local:account`; the dashboard reads them. `session:endpoint`, `session:openedTab`, `session:lastSyncEnd` and `local:lastEndpoint` belong to the service worker. `local:theme`, `local:sidebar`, `local:widths` and `local:searchIn` belong to the dashboard (`lib/ui/settings.ts`). `local:agreed` (`lib/consent.ts`) is the user's agreement: the welcome page writes it, and the service worker reads it.
- **The library.** One Dexie database for each X account, `bookd-<userId>` (`lib/db/library.ts`). The service worker writes bookmarks. The offscreen document writes vectors, the texts and small copies of pictures, proposals and automatic tags. The dashboard writes tags, notes and removals (`lib/db/tags.ts`, `lib/db/edits.ts`), and accepts and drops proposals, and changes their tags (`lib/db/proposals.ts`). An import (`lib/backup/import-library.ts`) is the one time that it writes bookmarks and what the other parts write for them. The dashboard reads with live queries, so no message tells it about new data.

### The way of a bookmark

1. The sync needs X's endpoint: the query ID, the variables and the bearer. Nothing of these is hard-coded. X's newer page has the first bookmarks in its HTML, so the content script fetches `/i/history` and reads the endpoint from it (`lib/x/page-endpoint.ts`). X's older page sends a `Bookmarks` request instead: `webRequest.onSendHeaders` in the service worker sees it (`lib/background/endpoint.ts`), and the sync opens X's bookmarks page in a background tab for that. X's newer page asks `api.x.com`; the extension sends the same request to `x.com/i/api`, so that `ct0` goes to x.com only. When X shows no endpoint at all, the sync uses the one of the last sync that worked (`local:lastEndpoint`).
2. `lib/background/sync-controller.ts` picks an X tab and a mode, and runs the loop of `lib/sync/engine.ts`. The loop asks the content script for each page (`lib/x/fetch-page.ts`), and `lib/x/parse.ts` reads X's answer. It reads two layouts: the newer one of `BookmarkTimeline`, and the older one, which saved posts in a library still have.
3. `savePage` (`lib/db/save-page.ts`) writes, in one transaction: the bookmark, the raw answer, a `texts` row, a pending job `text:<id>`, a pending job `image:<id>` when its pictures are new, and a higher `textsRev` in `meta`.
4. The dashboard watches `textsRev` and adds the new texts to its MiniSearch index (`lib/search/watch-texts.ts`).
5. The service worker wakes the offscreen document after each saved page. `lib/indexer/runner.ts` takes the pending text jobs, newest bookmark first, and writes `vectors` rows. When no text waits, `lib/indexer/image-runner.ts` takes the image jobs.

A quick sync stops where the last finished sync began: at two bookmarks in a row of `head` (`SyncRow` in `lib/model.ts`), the IDs of that sync's first page. A known bookmark alone proves nothing, because a sync can stop halfway. Only a sync that read down to the old `head`, or to the end of the list, writes a new one. With no `head` yet, a quick sync stops at the first page with nothing new. A sync from an opened dashboard or the Sync button is a full one when the last full one is a week old (`FULL_EVERY_MS`), when one did not finish, or when there is no `head`. A full sync reads everything, can continue from a saved cursor, and at its end marks what it did not see as `onX: 0` ("No longer on X"). A new bookmark on X starts a quick sync 1.2 seconds after X confirmed it, and one more a minute later when the first one saved nothing: a POST of `CreateBookmark` to x.com (older page) or of `BookmarkAdd` to `api.x.com` (newer page), seen by a listener of its own (`lib/background/new-bookmark.ts`).

A **check** (`lib/background/auto-check.ts`) is a quick sync that the user did not ask for. It finds bookmarks from another device when an X page comes into view (3 hours after the last sync), or when the user comes back to an open dashboard (10 minutes, or an hour when it has to open X). A check from an X page opens no tab. Every check gives up when X asks to wait, stays with the account of the open library, and leaves the shown status as it was when it fails.

## Conventions

- **Dependencies are passed in.** A module of `lib/` exports a factory that takes a `deps` object: timers, `sleep`, `now`, `random`, tabs, the worker. The entrypoints give the real Chrome APIs, and the unit tests give fakes. Keep new logic testable in the same way.
- **Tests sit next to the code** as `*.test.ts(x)`. Shared helpers are in `testing.ts` files and `testing/` folders, for example `lib/x/testing/make-x-page.ts`, which makes X answers with made-up posts.
- **Files that Node loads outside Vite.** `lib/embed/model.ts`, `lib/embed/chunk.ts`, `lib/search/floor.ts`, `lib/db/main-text.ts` and every file in `lib/tags/` are imported by `tools/` and `e2e/` with plain `node`. They import nothing, or types only; the files in `lib/tags/` import each other with relative paths that end in `.ts`. Each has a comment at its top that says so.
- **American English** in every text: the page, the documents, the comments, the names in the code and the made-up posts ("organize", "color", "center", "canceled").
- `@/` is `src/`. `defineBackground` and `defineContentScript` are WXT auto-imports.

## Rules that the code keeps

- **Nothing before the user agrees.** `Welcome` (`lib/ui/Welcome.tsx`) stands in the place of `App` until then, and the service worker starts no sync and saves no endpoint (`ifAgreed` in `lib/consent.ts`). A new listener or a new way to start a sync needs the same gate. The Chrome Web Store asks for it.
- **What Bookd does with data is told in three places:** the welcome page, `PRIVACY.md` and `docs/store/README.md` (the forms of the store). A new kind of data, host or permission changes all three.
- **The session token `ct0`.** The content script reads it for one request and puts it in one header to x.com (`lib/x/fetch-page.ts`). Never store it, never return it, never send it to another host or to another part of the extension. The request uses `redirect: 'error'` for that reason.
- **`webRequest`.** The listener must not ask for `'extraHeaders'`: the header list would then hold the cookie. Only the `authorization` value is read: the token of X's web client, the same for every user. It is stored with the endpoint. `BOOKMARKS_PATTERN` lets only X's `Bookmarks` request through to this listener, as the text for the store says. The listener for new bookmarks asks for no headers at all.
- **No `x-client-transaction-id`.** The extension's own requests do not carry that header, and the extension must not compute it.
- **The pace of the sync** (`lib/sync/pace.ts`): 600 to 2,000 ms between pages, 90 seconds or more after an HTTP 429, three retries at most, and a reserve of calls that is left to X's own page. Do not make the sync faster.
- **Hosts.** The extension asks x.com for bookmarks, `pbs.twimg.com` for the avatars and small pictures of the list and for the pictures whose text it reads, `pbs.twimg.com` and `video.twimg.com` for the media of an opened bookmark (`isXMediaAddress` in `lib/images/pictures-of.ts`) and for the files that the user downloads, and `huggingface.co` with the file hosts that it redirects to for the models. Nothing else. The host permission for `api.x.com` is only for noticing a new bookmark: `ADD_BOOKMARK_PATTERNS` names that one request, and the extension never sends a request there.
- **The picture comes from X at the size "medium"** (`fetch-picture.ts`), with no cookie and no referrer. The host permission for `pbs.twimg.com` is what keeps the `Origin` header with the extension's ID out of the request: do not remove it.
- **A video that "Download all" loads names the extension to X:** there is no host permission for `video.twimg.com`. Do not add one without the owner: Chrome's text about the permissions then says "a number of websites" and no longer names the hosts.
- **No address of code on another host in the package.** The store can reject it, also when it is never used. `withoutCdn` in `wxt.config.ts` takes jsDelivr out of the libraries, and `e2e/package.spec.ts` looks for the rest.
- **The manifest.** The summary and the version come from `package.json`, and the icons from `public/icon/`. `cross_origin_embedder_policy` is `credentialless`: the model needs an isolated page for several threads, and `require-corp` would block X's media.
- **`removeBookmarks`** (`lib/db/edits.ts`) deletes a bookmark from eight stores and takes it out of the proposals. A new store that holds rows of a bookmark must be added there. X is not touched, and a sync that finds the post on X adds it again as a new bookmark.
- **The offscreen document** holds the vectors in memory. After a removal the dashboard sends `forget` over the port.
- No test asks the real X or the real Hugging Face. Keep it so.

### A model and its vectors

`TEXT_MODEL` in `lib/embed/model.ts` names the model, one commit of its repository, and an `id`. Each vector row stores that `id`.

- A change of the model, its commit, the pooling, the chunks (`lib/embed/chunk.ts`) or the text that is embedded (`meaningText` in `lib/db/main-text.ts`) needs a new `id`. The indexer then removes the vectors of the older `id` and makes them again (`requeueOtherModels`).
- **`PICTURE_LIMITS`** (`lib/search/floor.ts`) come from the owner's clicks, on small copies that Chromium scaled to 224 px with `resizeQuality: 'high'`. Another size or quality of the copies (`small-copy.ts`), or another scaling (`scaled` in `picture-worker.ts`), needs a new `id` and new numbers. Node's scaling gives clearly other vectors, so it cannot measure them.
