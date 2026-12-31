# Browser tests

`e2e/fixtures.ts` starts Playwright's Chromium with the built extension. The flag `--host-resolver-rules` sends every host name to `e2e/fake-x/server.ts`, which plays x.com, X's two media hosts and `huggingface.co` with made-up posts and the local copies of the models.

- A test starts as a user who agreed on the welcome page. `test.use({ agreed: false })` starts as a new one.
- `test.use({ screenReader: true })` starts Chrome as it works with a screen reader. Only then it warns about a hidden focus.
- Playwright shows every page as visible, so a change of the tab gives no `visibilitychange`. `comeBack` in `e2e/sync.spec.ts` sends it.
- A request for a host that the stand-in does not play is listed in `fakeX.strangers`.
- `fakeX.pictures` says which picture has words in it (`e2e/fake-x/words.png`), which one is a bar chart (`chart.png`) and which one X no longer has. Every other picture is one pixel, and the reader reads those too. Every video is a few bytes that no player can play.
- Chrome's window for a folder cannot be used in a test. `stubFolder` in `e2e/media.spec.ts` puts a folder of the browser's own storage in its place.
- `fakeX.log` tells the extension's requests from those of X's page by the missing `x-client-transaction-id` header (`own`).
- The posts and searches of the meaning tests are in `e2e/meaning-posts.ts`. They are tuned for the model in use: `tools/meaning-floor.ts --check` also checks them.
- A test that drags a row or aims the mouse at one waits for `rowsInPlace` first. The card of the first load can go in the middle of the drag: the rows then move up by about 200 px, and the test takes another post.
- A test that scrolls the list by script scrolls between two frames, in a timer task (`scroll` in `e2e/list.spec.ts`). A `scrollBy` inside `requestAnimationFrame` comes after the browser told the page the scroll position of that frame: the list library then corrects from the older position, and the step is lost.
- The posts of the proposal tests are in `e2e/tag-posts.ts`: three subjects of eight posts and thirty posts about other things. Four Postgres posts say `#performance`, which gives a further tag, and four say `#sql`, which means the same as the main tag and gives none. `tools/tag-limits.ts --check` checks them. The test browser has no built-in model, so a proposal there has a word of its bookmarks for a name.
- Playwright gives every download a name of its own, so a browser test sees the content of an exported file, not its name (`e2e/backup.spec.ts`).
