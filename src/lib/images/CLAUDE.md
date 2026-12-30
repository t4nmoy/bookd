# The text in pictures

- **One job for one bookmark** (`lib/indexer/image-jobs.ts`), with the pictures that a row can show, four at most (`picturesOf` in `lib/images/pictures-of.ts`). `finishImageJob` saves the texts (`texts` rows `ocr:<n>`), the vectors and the small copies (store `pictures`, version 5 of the database) in one transaction. A picture that has a `pictures` row with the same address is not loaded or read again.
- **A text that goes away becomes an empty row,** not a missing one: `watchTexts` hears only of rows with a higher `rev`.
- **The reader** is tesseract.js in a worker of its own (`ocr-worker.ts`, `text-reader.ts`), with English only. Its files are copied to `/ocr/` in the build (`wxt.config.ts`). The worker holds a lot of memory, so it ends when no picture waits.
- **No picture from X.** `fetchPicture` gives `null` for a picture that is gone and throws `NoAnswer` for the rest. Three bookmarks in a row with no picture end the run (`noPictures` in `IndexState`). It starts again at the next wake, or when the network is back.
