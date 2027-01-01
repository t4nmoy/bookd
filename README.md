# Bookd

[![Version in the Chrome Web Store](https://img.shields.io/chrome-web-store/v/fageflnicnlblakgknihfoidmgnkdlgl?label=Chrome%20Web%20Store)](https://chromewebstore.google.com/detail/bookd-search-and-organize/fageflnicnlblakgknihfoidmgnkdlgl)
[![Chrome 123 or newer](https://img.shields.io/badge/Chrome-123%2B-4285F4?logo=googlechrome&logoColor=white)](#requirements)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

Search and organize your X bookmarks. Everything stays on your machine.

Bookd is a Chrome extension that copies your X (Twitter) bookmarks into a library in your browser. Find a post by its words, by its meaning, or by the text in its pictures. Group your posts with tags that Bookd suggests from your own bookmarks. The models run in your browser, so there is no backend server, no sign-up and no analytics.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/search-dark.webp">
  <img alt="The Bookd dashboard. A search for “make a database faster” finds four posts about slow Postgres queries, and the first one is open beside the list." src="docs/images/search-light.webp">
</picture>

**[Install Bookd from the Chrome Web Store](https://chromewebstore.google.com/detail/bookd-search-and-organize/fageflnicnlblakgknihfoidmgnkdlgl)**. It is free.

## Contents

- [Features](#features)
- [Getting started](#getting-started)
- [Usage](#usage)
- [Privacy and permissions](#privacy-and-permissions)
- [How it works](#how-it-works)
- [Development](#development)
- [Limitations](#limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Acknowledgments](#acknowledgments)
- [License](#license)

## Features

- **Search by meaning.** "cheap flights" finds a post about low-cost airlines, even when no word is the same.
- **Search in pictures.** Bookd reads the words in screenshots and slides. If you turn it on, it also finds a photo by what it shows.
- **Suggested tags.** Bookd groups posts about the same subject and suggests a tag for each group. You accept, rename or drop it. New bookmarks that fit one of your tags get it automatically.
- **Tags by hand.** Drag a post onto a tag, or select many posts at once. Rename and merge tags, or split a long one into short ones.
- **Notes.** Write a note on any post. Search finds it too.
- **Media.** See every picture and video of your bookmarks on one page, filter them by tag, and download one or all of them.
- **Fast sync.** A post that you bookmark on X in the same Chrome is in Bookd a few seconds later. One that you bookmark on your phone comes when you open Bookd, or when you open X and the last sync is more than three hours old.
- **A copy that lasts.** A synced post stays in your library when it is gone from X, with small copies of its pictures.
- **Export and import.** Save the whole library in one file, and bring it back on another computer.
- **Light and dark themes, and keyboard shortcuts** for the things you do most.

| Suggested tags | Media |
|---|---|
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/suggested-tags-dark.webp"><img alt="Three suggested tags, each with its number of bookmarks and the buttons Accept and Drop." src="docs/images/suggested-tags-light.webp"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/media-dark.webp"><img alt="The pictures and videos of all bookmarks in four columns." src="docs/images/media-light.webp"></picture> |

<sub>The posts, people and pictures in these screenshots are made up.</sub>

## Getting started

### Requirements

- Google Chrome 123 or newer, on a desktop computer
- An X account that is logged in in the same Chrome

### Install

1. Open [Bookd in the Chrome Web Store](https://chromewebstore.google.com/detail/bookd-search-and-organize/fageflnicnlblakgknihfoidmgnkdlgl) and click **Add to Chrome**.
2. Click **Bookd** in the extensions menu (the puzzle piece in the toolbar). The dashboard opens and says what Bookd does with your data. When you agree, the first sync starts.

Chrome updates Bookd by itself, and your library stays.

> [!WARNING]
> Your library belongs to this installation. If you remove the extension, you start with an empty library, without your tags and notes. Save it first with [**Export library**](#export-and-import).

### The first run

1. Bookd loads your bookmarks from X, through an X tab that it opens in the background if you have none. It waits a moment between pages so that X does not limit your account. You can read and search what is there already.
2. It downloads the model for search by meaning: 110 MB, once.
3. It reads your bookmarks and suggests the first tags. This needs a library of at least 50 bookmarks.

### Install without the store

The [latest release](https://github.com/t4nmoy/bookd/releases/latest) has Bookd as a ZIP file. To build it yourself, see [Build from source](#build-from-source).

1. Download `bookd-<version>-chrome.zip` and unpack it into a folder that can stay where it is. Chrome runs Bookd from that folder.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder that has the file `manifest.json` in it.

This copy does not update itself. For a new version, replace the files in the same folder and click the reload button of Bookd on `chrome://extensions`. If you move or rename the folder, you start with an empty library.

### Move to the store version

A copy from a ZIP file or from source has a library of its own. To take it with you:

1. In the old copy, choose [**Export library**](#export-and-import).
2. Install Bookd from the store, open it, and let it find your X account.
3. Choose **Import library** there, and check your tags and notes.
4. Remove the old copy on `chrome://extensions`.

## Usage

### Search

One search box covers all of these. The button in the box, **Search in**, turns each one on or off.

| Search in | What it finds | Default |
|---|---|---|
| Words in the post | Words in the post, its author's name, its links and your note | On |
| Text in pictures | Words inside a screenshot or a slide | On |
| Similar meaning | Posts about the same thing in other words | On |
| What pictures show | A photo of a red car, for "a red car" | Off: downloads 154 MB, once |

### Export and import

Both are in the menu **More** at the bottom of the sidebar.

**Export library** saves one JSON file in your Downloads folder. It has your posts, tags and notes. For posts that are no longer on X, it also has their small pictures. The other pictures and all videos are not in it: Bookd loads them from X. The file is not encrypted.

**Import library** reads such a file and shows what is new before anything changes. It only adds: nothing in your library is deleted, and importing the same file twice changes nothing. A tag that you took off a post stays off. When a post has two different notes, you keep both. On a new computer, open Bookd and let it find your X account first.

### Keyboard shortcuts

| Key | What it does |
|---|---|
| <kbd>/</kbd> | Search |
| <kbd>↑</kbd> <kbd>↓</kbd> | Previous or next post |
| <kbd>t</kbd> | Tag the open post |
| <kbd>o</kbd> | Open the post on X |
| <kbd>Shift</kbd> <kbd>?</kbd> | Show all shortcuts |

## Privacy and permissions

- **Bookd asks first.** It reads nothing from X until you agree on its first page.
- **Your library stays in your browser.** Posts, tags, notes and search data are in Chrome's own storage. No bookmark, search or note is sent anywhere.
- **Bookd only reads from X.** It never posts, and never adds or removes a bookmark there.
- **Your X login stays with X.** Bookd does not read your password or your login cookie. X wants a security token (the cookie `ct0`) with each request. Bookd reads it for that one request, sends it only to `x.com`, and never stores it.

The [privacy policy](PRIVACY.md) has the details.

Bookd sends requests to these hosts and to no others:

| Host | What for |
|---|---|
| `x.com` | The list of your bookmarks |
| `pbs.twimg.com` | Pictures and avatars |
| `video.twimg.com` | Videos that you open or download |
| `huggingface.co` and its file servers | The files of the models, once |

Chrome gives Bookd these permissions:

| Permission | Why Bookd needs it |
|---|---|
| Access to `x.com` | To sync your bookmarks |
| Access to `api.x.com` | To notice that you bookmarked a post. Bookd sends no request there |
| Access to `pbs.twimg.com` | To read the text in pictures and to keep small copies |
| `webRequest` | To see which request X's page uses for bookmarks, and when you add one |
| `storage`, `unlimitedStorage` | To keep your library, your settings and the models |
| `offscreen` | To run the models outside the page, so that the page stays fast |
| `downloads` | To save pictures and videos that you download |

## How it works

```mermaid
flowchart LR
  X(["x.com"]) --> CS["Content<br/>script"]
  CS --> SW["Service<br/>worker"]
  SW --> DB[("Library<br/>IndexedDB")]
  DB <--> UI["Dashboard"]
  DB <--> OFF["Offscreen<br/>document"]
```

| Part | Job |
|---|---|
| Content script on `x.com` | Asks X for your bookmarks, one page at a time |
| Service worker | Runs the sync and saves each page of bookmarks |
| Offscreen document | Runs the models, reads the text in pictures and suggests tags |
| Dashboard | Shows the library, searches by words, and saves your tags and notes. For a search by meaning it asks the offscreen document |

Bookd is built with [WXT](https://wxt.dev/), React, TypeScript, [Dexie](https://dexie.org/), [MiniSearch](https://lucaong.github.io/minisearch/), [Transformers.js](https://huggingface.co/docs/transformers.js), [Tesseract.js](https://github.com/naptha/tesseract.js) and [Base UI](https://base-ui.com/). [CLAUDE.md](CLAUDE.md) describes the architecture in detail, with the rules that the code keeps.

## Development

### Build from source

You need [Node.js](https://nodejs.org/) 24, with npm.

```bash
git clone https://github.com/t4nmoy/bookd.git
cd bookd
npm install
npm run build
```

Load the folder `.output/chrome-mv3` as in [Install without the store](#install-without-the-store). On a Mac, press <kbd>⌘</kbd> <kbd>Shift</kbd> <kbd>.</kbd> in the dialog to see hidden folders. After a new build, click the reload button of Bookd on `chrome://extensions`.

### Commands

| Command | What it does |
|---|---|
| `npm run build` | Builds the extension into `.output/chrome-mv3` |
| `npm run zip` | Builds it and packs it into a ZIP file for the [Chrome Web Store](docs/store/README.md) |
| `npm run compile` | Checks the types |
| `npm run lint` | Looks for likely faults with [ESLint](https://eslint.org/) |
| `npm run format` | Formats the code with [Prettier](https://prettier.io/). `npm run format:check` only looks |
| `npm test` | Runs the unit tests |
| `npm run e2e` | Builds a separate copy and runs the browser tests, in about 8 minutes |

The browser tests need two downloads, once:

```bash
npm run e2e:browser   # Chromium for Playwright
npm run e2e:model     # the two models, 266 MB
```

They run against a local stand-in for X with made-up posts, so no test asks the real X.

```text
src/
  entrypoints/    The four parts of the extension: thin files that connect the code of lib/
  lib/
    background/   The service worker and the sync
    backup/       Export and import of the library
    db/           The library: its stores and everything that changes them
    embed/        The models
    images/       The text in pictures
    indexer/      The work on new bookmarks, one job at a time
    media/        The download of pictures and videos
    search/       Search by words and by meaning
    sync/         The pace and the steps of a sync
    tags/         Suggested and automatic tags
    testing/      Helpers of the unit tests
    ui/           The dashboard
    x/            Requests to X and the reading of its answers
tests/            The setup of the unit tests
e2e/              Browser tests, with the stand-in for X
tools/            Scripts that measure the limits of search and tags
```

Unit tests are next to the code that they test.

## Limitations

- **English works best.** The models and the reader of text in pictures know only English. Search by words also finds posts in other languages.
- **X can break the sync.** Bookd uses the same request as X's own bookmarks page, not the official API. When X changes that page, the sync can stop until Bookd gets an update. Your library and its search still work.
- **Desktop Chrome only.** Other browsers are not tested.

## Roadmap

- An automatic backup, and an export for spreadsheets and Markdown
- A button that loads the whole thread of a bookmark
- Search in the pages that a post links to, off until you turn it on
- Related bookmarks and duplicates
- A settings page

## Contributing

Report bugs and ask questions in the [issues](https://github.com/t4nmoy/bookd/issues). For a larger change, open an issue before you write code.

Before you open a pull request:

1. Read [CLAUDE.md](CLAUDE.md), and the `CLAUDE.md` in the folder that you change.
2. Add tests next to the code. Use made-up posts only, never real ones.
3. Run `npm run format`, `npm run lint`, `npm run compile` and `npm test`. Run `npm run e2e` when the change is visible in the browser.

Ask first about a new permission, a new host or a new package.

## Acknowledgments

- [bge-base-en-v1.5](https://huggingface.co/BAAI/bge-base-en-v1.5) by BAAI, for search by meaning and for tags
- [CLIP](https://github.com/openai/CLIP) by OpenAI, for what pictures show
- [Tesseract](https://github.com/tesseract-ocr/tesseract), for the text in pictures

Bookd is an independent project. It is not affiliated with X Corp.

## License

Bookd is available under the [MIT License](LICENSE).
