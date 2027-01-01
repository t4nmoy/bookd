# Publishing Bookd in the Chrome Web Store

Bookd is in the store since January 1, 2027: [the listing](https://chromewebstore.google.com/detail/bookd-search-and-organize/fageflnicnlblakgknihfoidmgnkdlgl).

The texts and pictures for the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), in the order of its tabs. When Bookd handles data in another way, change these together: this file, [PRIVACY.md](../../PRIVACY.md) and the welcome page (`src/lib/ui/Welcome.tsx`). The store can reject an extension when they disagree.

## Before the first upload

1. Make the GitHub repository public. The privacy policy, the homepage and the support link are there, and the store rejects a policy that does not open.
2. Register as a developer. Google asks for a one-time fee and for 2-Step Verification.
3. On the **Account** page, set the publisher name and verify a contact email. Both are public in the listing. The email of the developer account cannot be changed later.
4. Say there whether you are a trader. The listing shows it.

## Each release

1. Raise `version` in `package.json`. The store takes no version twice.
2. Run `npm run compile`, `npm test` and `npm run e2e`.
3. Run `npm run zip`. The file is `.output/bookd-<version>-chrome.zip`.
4. Upload it on the **Package** tab, and check the texts below.
5. Click **Submit for review**. Clear the checkbox for publishing by itself if you want to choose the moment. An approved version waits for 30 days.
6. Create the GitHub release, with the same ZIP file and the pushed commit that it was built from. There is no need to wait for the review:

   ```bash
   gh release create v<version> .output/bookd-<version>-chrome.zip --target <full commit hash> --title "Bookd <version>" --notes-file <file>
   ```

   The README links to the latest release. If the review asks for other code, leave this release as it is and start again with a higher version.

Google says that most reviews take a few days, and some a few weeks.

## Store listing

The name and the summary come from the package (`wxt.config.ts` and `package.json`).

- **Category:** Tools
- **Language:** English
- **Homepage URL:** `https://github.com/t4nmoy/bookd`
- **Support URL:** `https://github.com/t4nmoy/bookd/issues`
- **Mature content:** No

| Field | File |
|---|---|
| Store icon | [`public/icon/128.png`](../../public/icon/128.png) |
| Screenshots, in this order | `screenshot-1.png` to `screenshot-5.png` |
| Small promo tile | `promo-small.png` |
| Marquee promo tile | `promo-marquee.png` |

The posts and people in the screenshots are made up. [`src/assets/logo.svg`](../../src/assets/logo.svg) is the source of the icons and of the logo in the sidebar.

**Description:**

```text
Bookd turns your X (Twitter) bookmarks into a library that you can search and organize. It runs in your browser: no backend server, no sign-up, no analytics.

FIND A POST AGAIN
• Search by words, or by meaning: "cheap flights" finds a post about low-cost airlines.
• Search the text in pictures, such as screenshots and slides.
• Turn on "What pictures show" to find a photo by what is in it.

KEEP IT IN ORDER
• Bookd groups posts about the same subject and suggests a tag for each group. You accept, rename or drop it.
• New posts that fit one of your tags get it automatically.
• Drag a post onto a tag, tag many at once, and write notes that the search finds too.

SEE YOUR MEDIA
• All pictures and videos of your bookmarks on one page, filtered by tag.
• Save them to your computer.

KEEP WHAT YOU SAVED
• A synced post stays in your library when it is gone from X.
• Export the whole library to one file, and import it on another computer.
• A post that you bookmark on X is in Bookd a few seconds later. One that you bookmark on your phone comes when you open Bookd.

YOUR DATA
Bookd reads your bookmarks from X with the login of this browser and keeps them in Chrome's storage on your computer. Your posts, tags, notes and searches are sent to nobody. Bookd never posts, and never changes your bookmarks on X. It asks for your agreement before it reads anything.

GOOD TO KNOW
• You need to be logged in to X in the same Chrome.
• The first start downloads a search model of 110 MB from Hugging Face, once. "What pictures show" needs another 154 MB, and only when you turn it on.
• Search by meaning works best in English.
• If you remove Bookd from Chrome, your library is deleted. Export it first to keep your tags and notes.

Bookd is open source (MIT). It is an independent project and is not affiliated with X Corp.
```

## Privacy

**Single purpose:**

```text
Bookd lets users search and organize their own X (Twitter) bookmarks. It copies the bookmarks of the logged-in X account into a library in the browser, where the user searches them, tags them, adds notes, and views or saves their pictures and videos.
```

**Permission justifications:**

`webRequest`

```text
X has no fixed address for a user's bookmarks. Bookd observes the Bookmarks request of X's own page to learn its current address, and the "add bookmark" request to know when to sync. The listeners are limited to these requests on x.com and api.x.com. They only observe: nothing is blocked or changed, and the cookie header is not requested.
```

`storage`

```text
Keeps the user's settings (theme, sidebar, column widths, search options), the user's agreement from the first page, the state of the last sync and the number of the tab that it opened, the details of X's bookmarks request (its address and the access token of X's website, which is the same for every user), and the ID and handle of the X account, so that each account has its own library.
```

`unlimitedStorage`

```text
The library is in IndexedDB on the user's computer: thousands of posts, small copies of their pictures, and search data. The files of the search models (110 MB, and 154 MB for an optional feature) are in cache storage. Together they can pass Chrome's normal limit, and Chrome could then delete the user's tags and notes.
```

`offscreen`

```text
The search models and the reader of text in pictures run in web workers in an offscreen document. A service worker cannot start web workers, and the work must continue while the dashboard is closed. The document closes when the work is done.
```

`downloads`

```text
Saves pictures and videos of the user's bookmarks to the computer, only when the user clicks "Download" or "Download all", and a copy of the library, only when the user clicks "Save file" in "Export library".
```

Host permissions

```text
x.com: a content script asks X for the bookmarks of the logged-in user, from X's own site. It also tells Bookd when the user looks at x.com, so that Bookd can look for new bookmarks, at most every three hours. Bookd does not use which page it is. api.x.com: only to observe the "add bookmark" request of X's page, so that a new bookmark is synced. Bookd sends no request there. pbs.twimg.com: X's picture server. Bookd reads the text in the pictures of the user's bookmarks and keeps small copies.
```

**Remote code:** No, I am not using remote code.

If the form asks for a reason:

```text
All JavaScript and WebAssembly is in the package, including ONNX Runtime and Tesseract. The files from Hugging Face are model weights, a tokenizer and settings in JSON: data that the packaged code reads.
```

**Data usage.** Check these four:

| Data | Reason |
|---|---|
| Personally identifiable information | The ID and handle of the user's X account |
| Authentication information | X's security token goes into each request to `x.com`. It is not stored |
| User activity | Bookd notices when the user adds a bookmark on X |
| Website content | The posts, pictures and links of the bookmarks |

Then check all three statements: no sale of data, no use for another purpose, no use for credit or lending.

**Privacy policy URL:** `https://github.com/t4nmoy/bookd/blob/master/PRIVACY.md`

## Distribution

- **Visibility:** Public
- **Payments:** free of charge
- **Regions:** all

## Test instructions

```text
Bookd needs an X account that is logged in in the same Chrome, with some bookmarks. No other account is needed.

1. Log in to https://x.com and bookmark a few posts.
2. Click the Bookd icon. The dashboard opens with a welcome page that says what Bookd does with the user's data.
3. Click "Agree and load my bookmarks". Bookd reads nothing before this click. The bookmarks appear in the list.
4. The first start downloads a search model (110 MB) from huggingface.co. Search by words works at once, and search by meaning after the download.
5. Search in the box at the top, open a post, press T to add a tag, and write a note.

Tags are suggested in a library of 50 or more bookmarks. Without a login at X, Bookd shows "You are not logged in to X."
```
