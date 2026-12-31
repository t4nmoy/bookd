import { expect, it, vi } from 'vitest';
import { type LibraryDb, openLibrary } from '@/lib/db/library';
import { proposalsPage, saveProposals } from '@/lib/db/proposals';
import { addTag, ensureTag, listTags } from '@/lib/db/tags';
import { mediaOf } from '@/lib/media/media-of';
import { makeBookmark, makeMedia } from '@/lib/testing/make-post';
import { tagIdsOf } from '@/lib/testing/tag-ids';
import { type Undo, libraryActions } from './actions';
import { DOWNLOAD_PROBLEM, NOTHING_LEFT } from './media-text';
import { NAME_TAKEN, SAVE_PROBLEM } from './organize-text';

async function setup(userId: string, openTag: 'A' | null = null) {
  const db: LibraryDb = openLibrary(userId);
  await db.bookmarks.bulkPut([makeBookmark(1), makeBookmark(2)]);
  const a = (await ensureTag(db, 'A'))!.id;
  const b = (await ensureTag(db, 'B'))!.id;
  const onProblem = vi.fn();
  const ask = vi.fn();
  const onUndo = vi.fn<(undo: Undo | null) => void>();
  const startDownload = vi.fn(async (_address: string, _name: string) => 1);
  const actions = libraryActions({ db, openTagId: openTag === null ? null : a, ask, onProblem, onUndo, startDownload });
  const tagsOf = (id: string) => tagIdsOf(db, id).then((ids) => ids.map((tagId) => (tagId === a ? 'A' : 'B')).sort());
  return { db, a, b, actions, onProblem, ask, onUndo, startDownload, tagsOf };
}

it('adds a tag and takes it off', async () => {
  const t = await setup('300');
  t.actions.addTag(['1', '2'], t.a);
  await vi.waitFor(async () => expect(await t.tagsOf('2')).toEqual(['A']));
  t.actions.removeTag(['2'], t.a);
  await vi.waitFor(async () => expect(await t.tagsOf('2')).toEqual([]));
  expect(await t.tagsOf('1')).toEqual(['A']);
  expect(t.onProblem.mock.calls).toEqual([[null], [null]]);
});

it('moves out of the open tag', async () => {
  const t = await setup('301', 'A');
  await addTag(t.db, ['1'], t.a);
  t.actions.moveTo(['1'], t.b);
  await vi.waitFor(async () => expect(await t.tagsOf('1')).toEqual(['B']));
});

it('moves out of a tag that is not open, and takes it back', async () => {
  const t = await setup('313');
  await addTag(t.db, ['1'], t.a);
  t.actions.moveTo(['1'], t.b, t.a);
  await vi.waitFor(async () => expect(await t.tagsOf('1')).toEqual(['B']));
  await vi.waitFor(() => expect(t.onUndo.mock.lastCall![0]?.text).toBe('Moved to "B"'));
  await t.onUndo.mock.lastCall![0]!.restore();
  expect(await t.tagsOf('1')).toEqual(['A']);
});

it('only adds the tag when no tag is open', async () => {
  const t = await setup('302');
  await addTag(t.db, ['1'], t.a);
  t.actions.moveTo(['1'], t.b);
  await vi.waitFor(async () => expect(await t.tagsOf('1')).toEqual(['A', 'B']));
});

it('says when a change was not saved, and takes the message away at the next change', async () => {
  const t = await setup('303');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const put = vi.spyOn(t.db.bookmarkTags, 'bulkPut').mockRejectedValue(new Error('The disk is full.'));
  t.actions.addTag(['1'], t.a);
  await vi.waitFor(() => expect(t.onProblem.mock.calls).toEqual([[null], [SAVE_PROBLEM]]));
  expect(await t.tagsOf('1')).toEqual([]);
  put.mockRestore();
  t.actions.addTag(['1'], t.a);
  await vi.waitFor(async () => expect(await t.tagsOf('1')).toEqual(['A']));
  expect(t.onProblem.mock.calls).toEqual([[null], [SAVE_PROBLEM], [null]]);
});

it('saves a note', async () => {
  const t = await setup('304');
  t.actions.setNote('1', 'Read this again.');
  await vi.waitFor(async () => expect((await t.db.bookmarks.get('1'))!.note).toBe('Read this again.'));
});

const names = async (db: LibraryDb) => (await listTags(db)).map((tag) => tag.name);

it('makes a tag and hands it on', async () => {
  const t = await setup('330');
  const onTag = vi.fn();
  t.actions.newTag('Rice', onTag);
  await vi.waitFor(() => expect(onTag).toHaveBeenCalledTimes(1));
  expect(await names(t.db)).toEqual(['A', 'B', 'Rice']);
  expect(onTag).toHaveBeenCalledWith((await listTags(t.db))[2]!.id);
  // The tag that has the name already.
  t.actions.newTag('a', onTag);
  await vi.waitFor(() => expect(onTag).toHaveBeenLastCalledWith(t.a));
  expect(await names(t.db)).toEqual(['A', 'B', 'Rice']);
});

it('says when a tag was not made, and hands none on', async () => {
  const t = await setup('331');
  const onTag = vi.fn();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(t.db.tags, 'add').mockRejectedValue(new Error('The disk is full.'));
  t.actions.newTag('Rice', onTag);
  await vi.waitFor(() => expect(t.onProblem.mock.calls).toEqual([[null], [SAVE_PROBLEM]]));
  expect(onTag).not.toHaveBeenCalled();
});

it('renames a tag, but not to the name of another one', async () => {
  const t = await setup('332', 'A');
  t.actions.renameTag(t.a, 'Alpha');
  await vi.waitFor(async () => expect(await names(t.db)).toEqual(['Alpha', 'B']));
  expect(t.onProblem.mock.calls).toEqual([[null]]);
  t.actions.renameTag(t.a, 'b');
  await vi.waitFor(() => expect(t.onProblem).toHaveBeenLastCalledWith(NAME_TAKEN));
  expect(await names(t.db)).toEqual(['Alpha', 'B']);
});

it('renames a proposal and one of its further tags', async () => {
  const t = await setup('333');
  await saveProposals(t.db, [{ name: 'linux', bookmarkIds: ['1', '2'], extras: [{ word: 'infosec', bookmarkIds: ['1'] }] }], 15, 1);
  const { id } = (await proposalsPage(t.db)).proposals[0]!;
  t.actions.renameProposal(id, 'Security', 'infosec');
  const now = async () => (await proposalsPage(t.db)).proposals[0];
  await vi.waitFor(async () =>
    expect(await now()).toMatchObject({ name: 'linux', nameFrom: 'words', extras: [{ word: 'infosec', name: 'Security' }] }),
  );
  t.actions.renameProposal(id, 'Linux servers');
  await vi.waitFor(async () => expect(await now()).toMatchObject({ name: 'Linux servers', nameFrom: 'user' }));
});

it('passes a question on to the page', async () => {
  const t = await setup('305');
  t.actions.ask({ kind: 'remove', bookmarkIds: ['1'] });
  expect(t.ask).toHaveBeenCalledWith({ kind: 'remove', bookmarkIds: ['1'] });
});

it('accepts a proposal and drops one', async () => {
  const t = await setup('305');
  await saveProposals(
    t.db,
    [
      { name: 'Rice', bookmarkIds: ['1', '2'] },
      { name: 'Soup', bookmarkIds: ['2'] },
    ],
    15,
    1,
  );
  const [rice, soup] = (await proposalsPage(t.db)).proposals;
  t.actions.acceptProposal(rice!.id);
  await vi.waitFor(async () => expect((await listTags(t.db)).map((tag) => tag.name)).toEqual(['A', 'B', 'Rice']));
  t.actions.dropProposal(soup!.id);
  await vi.waitFor(async () => expect((await proposalsPage(t.db)).proposals).toEqual([]));
  expect((await listTags(t.db)).map((tag) => tag.name)).toEqual(['A', 'B', 'Rice']);
});

it('says when a proposal was not accepted', async () => {
  const t = await setup('306');
  await saveProposals(t.db, [{ name: 'Rice', bookmarkIds: ['1', '2'] }], 15, 1);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(t.db.proposals, 'delete').mockRejectedValue(new Error('The disk is full.'));
  t.actions.acceptProposal((await proposalsPage(t.db)).proposals[0]!.id);
  await vi.waitFor(() => expect(t.onProblem.mock.calls).toEqual([[null], [SAVE_PROBLEM]]));
  expect((await listTags(t.db)).map((tag) => tag.name)).toEqual(['A', 'B']);
});

it('changes the tags of a proposal: a further tag out, a tag off one bookmark, a bookmark out', async () => {
  const t = await setup('307');
  const extras = [
    { word: 'infosec', bookmarkIds: ['1', '2'] },
    { word: 'cron', bookmarkIds: ['1'] },
  ];
  await saveProposals(t.db, [{ name: 'linux', bookmarkIds: ['1', '2'], extras }], 15, 1);
  const { id } = (await proposalsPage(t.db)).proposals[0]!;
  const now = async () => {
    const proposal = (await proposalsPage(t.db)).proposals[0]!;
    return [proposal.bookmarkIds.join(), ...(proposal.extras ?? []).map((extra) => `${extra.word}: ${extra.bookmarkIds.join()}`)];
  };
  t.actions.dropProposalTag(id, 'cron');
  await vi.waitFor(async () => expect(await now()).toEqual(['1,2', 'infosec: 1,2']));
  t.actions.takeOffProposalTag(id, 'infosec', '2');
  await vi.waitFor(async () => expect(await now()).toEqual(['1,2', 'infosec: 1']));
  t.actions.leaveProposal(id, '1');
  await vi.waitFor(async () => expect(await now()).toEqual(['2']));
  expect(t.onProblem.mock.calls).toEqual([[null], [null], [null]]);
});

const lastUndo = async (onUndo: { mock: { lastCall?: [Undo | null] } }) => {
  await vi.waitFor(() => expect(onUndo.mock.lastCall?.[0]).toBeTruthy());
  return onUndo.mock.lastCall![0]!;
};

it('offers to undo an added tag, a removed tag and a move', async () => {
  const t = await setup('320', 'A');
  t.actions.addTag(['1', '2'], t.a);
  const added = await lastUndo(t.onUndo);
  expect(added.text).toBe('"A" added to 2 bookmarks');
  t.actions.moveTo(['1'], t.b);
  await vi.waitFor(async () => expect(await t.tagsOf('1')).toEqual(['B']));
  const moved = await lastUndo(t.onUndo);
  expect(moved.text).toBe('Moved to "B"');
  await moved.restore();
  expect(await t.tagsOf('1')).toEqual(['A']);
  t.actions.removeTag(['1'], t.a);
  await vi.waitFor(async () => expect(await t.tagsOf('1')).toEqual([]));
  const removed = await lastUndo(t.onUndo);
  expect(removed.text).toBe('"A" taken off');
  await removed.restore();
  expect(await t.tagsOf('1')).toEqual(['A']);
});

it('offers to undo each change of a proposal, and "Accept" and "Drop" take the offer away', async () => {
  const t = await setup('323');
  await saveProposals(t.db, [{ name: 'Rice', bookmarkIds: ['1', '2'], extras: [{ word: 'basmati', bookmarkIds: ['1', '2'] }] }], 15, 1);
  const now = async () => (await proposalsPage(t.db)).proposals;
  const was = await now();
  const id = was[0]!.id;
  const texts: string[] = [];
  for (const change of [
    () => t.actions.leaveProposal(id, '1'),
    () => t.actions.takeOffProposalTag(id, 'basmati', '1'),
    () => t.actions.dropProposalTag(id, 'basmati'),
  ]) {
    t.onUndo.mockClear();
    change();
    const undo = await lastUndo(t.onUndo);
    texts.push(undo.text);
    expect(await now()).not.toEqual(was);
    await undo.restore();
    expect(await now()).toEqual(was);
  }
  expect(texts).toEqual(['Taken out of "Rice"', '"basmati" taken off', '"basmati" left out']);
  t.actions.dropProposal(id);
  expect(t.onUndo.mock.lastCall).toEqual([null]);
  t.onUndo.mockClear();
  t.actions.acceptProposal(id);
  expect(t.onUndo.mock.lastCall).toEqual([null]);
});

it('a new change takes the last undo away at once', async () => {
  const t = await setup('321');
  t.actions.addTag(['1'], t.a);
  await lastUndo(t.onUndo);
  t.actions.addTag(['2'], t.b);
  expect(t.onUndo.mock.lastCall).toEqual([null]);
});

it('offers no undo when nothing changed', async () => {
  const t = await setup('322');
  t.actions.removeTag(['1'], t.a);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(t.onUndo.mock.calls).toEqual([[null]]);
});

it('downloads the original of a picture, and says when nobody has it any more', async () => {
  const t = await setup('9820');
  const media = mediaOf(makeBookmark(1, { media: [makeMedia()] }));
  const ask = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response('data', { headers: { 'content-type': 'image/jpeg' } }));
  await t.actions.download(media);
  expect(ask.mock.calls[0]![0]).toBe('https://pbs.twimg.com/media/made-up?format=jpg&name=orig');
  expect(t.startDownload).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/^blob:/),
    `Bookd/${makeBookmark(1).author.handle}_1_1.jpg`,
  );
  expect(t.onProblem).toHaveBeenLastCalledWith(null);
  ask.mockImplementation(async () => new Response('', { status: 404 }));
  await t.actions.download(media);
  expect(t.onProblem).toHaveBeenLastCalledWith(NOTHING_LEFT);
});

it('says when X did not give a file', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('', { status: 503 }));
  const t = await setup('9821');
  await t.actions.download(mediaOf(makeBookmark(1, { media: [makeMedia()] })));
  expect(t.onProblem).toHaveBeenLastCalledWith(DOWNLOAD_PROBLEM);
});
