# Privacy policy of Bookd

Last changed: January 1, 2027

Bookd is a Chrome extension that copies your X (Twitter) bookmarks into a library in your browser, so that you can search and organize them. The developer of Bookd receives no data from it: there is no Bookd server, no account and no analytics.

Bookd asks for your agreement on its first page. Before you agree, it reads nothing from X and stores nothing.

## What Bookd reads, and why

| Data | Why |
|---|---|
| Your bookmarks on X: the posts with their authors, text, links, pictures and videos | To build your library |
| Which X account is logged in: its user ID and its handle | To keep one library for each account |
| X's security token (the cookie `ct0`), and your login on X, which Chrome adds to each request to `x.com` | X answers a request for your bookmarks only with them. Bookd reads the token for one request, sends it to `x.com` only, and never stores it. It does not read your password or your login cookie |
| The requests that X's own page sends for bookmarks | To learn the address that X uses for bookmarks, and to notice that you added one |
| That you look at a page of `x.com`. Bookd does not use which page it is | To look for bookmarks that you made on another device. Bookd does this at most every three hours |
| What you make in Bookd: tags, notes, searches and settings | To show them to you and to use them in the search |

Bookd reads no other website and no browsing history.

## What Bookd stores, and where

Your library is in Chrome's storage on your computer: the posts, with everything that X sends about each one (such as the number of likes, and whether you liked it), small copies of their pictures, the text that Bookd reads in the pictures, the search data that it makes from them, your tags and notes, the tags that Bookd suggests and those that you refused, the ID and handle of your X account, your settings, and the state of the last sync. Bookd also keeps the details of X's request for bookmarks, so that the next sync can repeat it: its address, and the access token of X's website, which is the same for every user. Searches are not stored. Chrome does not sync any of this to your other devices. Bookd does not encrypt it: a person who can use your computer account can read it.

"Export library" saves a copy in your Downloads folder, only when you choose it: the posts, your tags and notes, the tags that you refused, and the ID and handle of your X account. For posts that are no longer on X, it also has everything that X sent about them, their small pictures and the text in those pictures. This file is not encrypted either. Bookd sends it to nobody.

All models run on your computer. This includes the model that is built into Chrome, which Bookd uses to name a suggested tag when Chrome already has it.

## Who receives data

Bookd sells no data and gives none to advertisers or data brokers. It sends requests to these companies only:

| Company | What Bookd asks for | What the company learns |
|---|---|---|
| X Corp. (`x.com`, `pbs.twimg.com`, `video.twimg.com`) | Your bookmarks, and the pictures and videos in them | What it learns when you use X: your account, for the bookmarks, and your IP address. A video that you download also names the extension |
| Hugging Face (`huggingface.co` and its file servers) | The files of the search models, once for each model | Your IP address, the name of your browser, and that the request comes from Bookd. Nothing about your bookmarks or searches |

All requests use HTTPS. Your posts, tags, notes and searches are in none of them. A link that you click opens in Chrome like any other link.

## How to delete your data

- **One post:** choose "Remove from library". Your bookmark on X stays.
- **Everything:** remove Bookd from Chrome. Chrome then deletes the library, the settings and the models. Files that you downloaded or exported stay in their folder.

Bookd keeps your library until you do one of these.

## Limited Use

Bookd's use of the information that it receives through Chrome's extension APIs follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements. Bookd uses the data only for its single purpose, which is to search and organize your X bookmarks. No person reads it.

## Changes

A change of this policy gets a new date here. If Bookd starts to handle your data in another way, it tells you in the extension first.

## Contact

Ask questions in the [issues](https://github.com/t4nmoy/bookd/issues). Do not put private data there: they are public.
