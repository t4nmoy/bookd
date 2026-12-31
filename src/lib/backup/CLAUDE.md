# The file of "Export library", and "Import library"

`library-file.ts` says what the file is, `export-library.ts` makes it, and `import-library.ts` compares it with a library and adds what is new. The dialogs are `ExportDialog.tsx` and `ImportDialog.tsx` in `lib/ui/`.

- **What the file holds:** every parsed post with its note, the tags and which post has them, the tags that the user took off, and the suggestions that the user dropped. Only for a post that is no longer on X also its raw answer, its small pictures and their texts: for the others, X gives them again. No vectors, no settings, nothing about the login. A new store or a new kind of row needs a decision: in the file, or made again.
- **An import only adds.** It deletes nothing, and a second import of the same file changes nothing. What the library says wins: the name of a tag, a tag that the user took off (`tagRejections`), and its own note, with the other note below it.
- **`planImport` is the only place that compares.** The preview shows its counts, and `importLibrary` runs it again in its own transaction, because a sync can write in between.
- **The file comes from outside.** `readLibraryFile` refuses all of a file when one part has another shape. A new field that a request, a link or a file name uses needs its check there, and an address needs `isXMediaAddress` where it is asked for: the raw answer in the file is not checked.
- **A file of an older Bookd must stay readable.** A new field of the file is `optional`. A higher `FILE_VERSION` is only for a file that an older Bookd would read wrong: it then says that Bookd needs an update.
- **An imported bookmark is not new:** its text job has `again`, so Bookd puts no automatic tag on what the user left without one.
