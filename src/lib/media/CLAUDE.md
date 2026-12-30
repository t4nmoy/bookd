# The files of pictures and videos, and their download

- **The files** (`lib/media/`). `mediaOf` gives the media of a post, `withVideoFiles` reads the best file of a video from the saved answer of X, and `filesOf` gives names and addresses. A new name for a file breaks "A file that the folder has already is left out".
- **One picture or one post** goes through `chrome.downloads` (`download.ts`). A picture is loaded by the page first, so that the small copy can take the place of one that is gone. A video goes by its address: it can be larger than the memory.
- **"Download all"** writes into a folder that the user chose (`save-files.ts`, `folder.ts`), four files at a time. `DownloadLine` runs the job while it is on the page, so it must stay outside the parts that change with the view.
- **The size in the dialog** is an estimate: `BYTES_PER_PIXEL` for pictures, the length and the bitrate for videos.
