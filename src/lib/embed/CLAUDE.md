# The models

`MODELS` in `lib/embed/model.ts` names both, with the files that Bookd loads. When a model has loaded, its worker deletes every cached file of a model that is not in that list (`model-cache.ts`, which the dashboard uses too, to say whether a download is ahead). `createModelClient` is the part that the two embedders share: start, load, one call at a time, stop.

- Another text model has another scale of scores: `MEANING_LIMITS` and `TAG_LIMITS` need new numbers, and "Similar meaning" in `lib/ui/search-ways.ts` needs an example that works with it. Another picture model needs new `PICTURE_LIMITS`.
- For either one, change `ONNX_BYTES` in `e2e/get-model.ts` and the download size. The size is in several texts: search for "110 MB", "154 MB" and "266 MB" in the whole repository.
- After a change of the model, the limits, the chunks, `meaningText` or `e2e/meaning-posts.ts`, run `node tools/meaning-floor.ts --check`. It exits with 1 when `floor.ts` does not hold the numbers that the tool chooses.
- The model takes one text at a time (`lib/embed/embedder.ts`). A long text goes in chunk by chunk, so a query that arrives meanwhile goes first. Do not embed texts in batches: the 8-bit model then gives slightly different vectors.
- The offscreen document loads the model only for an open dashboard or for texts that wait, and it closes itself after 3 minutes with nothing to do.
- ONNX Runtime's WASM files come from the npm package and are copied to `/ort/` in the build (`wxt.config.ts`). The Chrome Web Store allows no code from a CDN.

## What pictures show

- **Off until the user turns it on:** `PICTURE_MODEL` (CLIP) is a download of 154 MB. The offscreen document cannot read the settings, so the dashboard sends the wish with `sight` over the port (`see` in `index-client.ts`), again to each new document. Off ends the worker (`picture-worker.ts`). The files stay in the cache of the browser.
- **The model sees the small copies** (`lookAtPictures` in `lib/indexer/picture-sight.ts`), and X is asked for nothing. It has no jobs: what waits is every `pictures` row with no `vectors` row of `PICTURE_MODEL.id`. An empty vector marks a picture that the model cannot take. `finishImageJob` takes the vector of a picture away that changed or is gone.
- **The indexer runs it before the image jobs and after them,** when no text waits. A second `VectorIndex` holds the vectors (`pictures` in `LibraryVectors`), and an answer to a search has both lists.
