import { useLiveQuery } from 'dexie-react-hooks';
import { Sparkles, Tag as TagIcon } from 'lucide-react';
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  type ListCounts,
  type ListView,
  countLists,
  isTagView,
  listIds,
  tagOfView,
  tagView,
  tagsOfView,
  viewAfterMerge,
} from '@/lib/db/list';
import { proposalsPage } from '@/lib/db/proposals';
import { loadSyncRow } from '@/lib/db/save-page';
import { colorTags, listTags } from '@/lib/db/tags';
import { countImageJobs } from '@/lib/indexer/image-jobs';
import { countTextJobs } from '@/lib/indexer/jobs';
import { startDownload } from '@/lib/media/chrome-downloads';
import { type PostMedia, libraryMedia, mediaOf } from '@/lib/media/media-of';
import type { Tag } from '@/lib/model';
import { PICTURE_LIMITS } from '@/lib/search/floor';
import { mergeHits } from '@/lib/search/merge';
import { TAG_LIMITS } from '@/lib/tags/limits';
import { syncStatusItem } from '@/lib/sync/status';
import { askForCheck, toBackground } from '@/lib/sync/to-background';
import { type DialogAsk, type Undo, libraryActions } from './actions';
import { BookmarkList } from './BookmarkList';
import { BookmarkPanel } from './BookmarkPanel';
import { Divider } from './Divider';
import { type DownloadJob, DownloadLine } from './DownloadLine';
import { carries } from './drag';
import { EmptyPost } from './EmptyPost';
import { type Progress, isFirstRun } from './first-run';
import { FirstRun, Skeleton } from './FirstRun';
import { postAddress } from './format';
import type { IndexClient } from './index-client';
import { LibraryDialogs } from './LibraryDialogs';
import { ListHead } from './ListHead';
import { meaningText } from './meaning-text';
import { MediaHead } from './MediaHead';
import { MediaPage } from './MediaPage';
import { MediaViewer } from './MediaViewer';
import { Notices } from './Notices';
import { type Organize, OrganizeContext } from './organize';
import {
  SAVE_PROBLEM,
  WORKING_TEXT,
  emptyListText,
  emptySearchText,
  listTitle,
  listsInWords,
  offText,
  organizeNotice,
} from './organize-text';
import { ProposalsView } from './ProposalsView';
import { SavedPictures } from './SavedPictures';
import { SearchBox } from './SearchBox';
import { SelectionBar } from './SelectionBar';
import { waysOff, withWaysOn } from './search-ways';
import { type SearchIn, searchInItem, sidebarItem, widthsItem } from './settings';
import { ShortcutsDialog } from './Shortcuts';
import { bestInList, meaningInList, shownIds } from './shown-ids';
import { type Showing, Sidebar } from './Sidebar';
import { useStoredItem } from './stored';
import './styles/index.css';
import { SyncLine } from './SyncLine';
import { UndoBar } from './UndoBar';
import { useKeywordSearch } from './use-keyword-search';
import { useLibrary } from './use-library';
import { type MediaKind, mediaKey, useListMedia } from './use-list-media';
import { useMeaningSearch } from './use-meaning-search';
import { useMediaQuery } from './use-media-query';
import { useOpenBookmark } from './use-open-bookmark';
import { useProposalNames } from './use-proposal-names';
import type { Reveal } from './use-reveal';
import { useSelection } from './use-selection';
import { useShortcuts } from './use-shortcuts';
import { useSyncLine } from './use-sync-line';

const NO_IDS: string[] = [];

// What the page "Media" shows: the media of all bookmarks or of some tags, and of which kind.
interface MediaFilter {
  view: ListView;
  kind: MediaKind;
}
const ALL_MEDIA: MediaFilter = { view: 'all', kind: 'all' };

// The list without the tags that are gone. All bookmarks when no tag is left, or for "No longer on X" with no such bookmark.
function settledView(view: ListView, counts: ListCounts | undefined, tags: Tag[] | undefined): ListView {
  if (view === 'gone' && counts?.gone === 0) return 'all';
  if (!isTagView(view) || tags === undefined) return view;
  return tagView(...tagsOfView(view, tags).map(({ id }) => id));
}

interface AppProps {
  // Tests give their own way to the offscreen document.
  connect?: (userId: string) => IndexClient;
}

export function App({ connect }: AppProps = {}) {
  const status = useStoredItem(syncStatusItem);
  const library = useLibrary();
  const db = library?.db ?? null;
  const [listView, setListView] = useState<ListView>('all');
  const [mediaFilter, setMediaFilter] = useState(ALL_MEDIA);
  const [showing, setShowing] = useState<Showing>('list');
  // The proposal that has its own page open.
  const [proposalId, setProposalId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // The open post of the lists, which stays while "Media" is on the page. There, the picture that is open.
  const [listOpenId, setListOpenId] = useState<string | null>(null);
  const [openMedia, setOpenMedia] = useState<PostMedia | null>(null);
  const [job, setJob] = useState<DownloadJob | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [dialog, setDialog] = useState<DialogAsk | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // What Bookd says about a run of "Suggest tags" or "Tag the untagged", and which of the two runs now.
  const [notice, setNotice] = useState<string | null>(null);
  const [working, setWorking] = useState<'propose' | 'tag' | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [help, setHelp] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);

  const wide = useMediaQuery('(min-width: 1000px)');
  const sidebar = useStoredItem(sidebarItem);
  const widths = useStoredItem(widthsItem);
  const savedSearchIn = useStoredItem(searchInItem);
  // A saved value from an older version names fewer ways of search.
  const searchIn = useMemo(() => ({ ...searchInItem.fallback, ...savedSearchIn }), [savedSearchIn]);
  const setSearchIn = (next: SearchIn) => void searchInItem.setValue(next);
  const strip = !wide || sidebar === 'strip';
  // The whole sidebar on top of the list, while the strip is in its place. 'drag': until the end of a drag, because the tags are its targets.
  const [over, setOver] = useState<'open' | 'drag' | null>(null);
  const toggleSidebar = () => {
    if (!wide || over !== null) setOver(over === null ? 'open' : null);
    else void sidebarItem.setValue(strip ? 'open' : 'strip');
  };
  useEffect(() => {
    if (!strip) setOver(null);
  }, [strip]);

  const counts = useLiveQuery(() => (db ? countLists(db) : undefined), [db]);
  const tags = useLiveQuery(() => (db ? listTags(db) : undefined), [db]);
  const proposed = useLiveQuery(() => (db ? proposalsPage(db) : undefined), [db]);
  const inGrid = showing === 'media';
  const view = inGrid ? mediaFilter.view : listView;
  const openId = inGrid ? (openMedia?.bookmarkId ?? null) : listOpenId;
  const proposalsOpen = showing === 'proposals' && proposed !== undefined && proposed.proposals.length > 0;
  const proposal = proposalsOpen ? proposed.proposals.find(({ id }) => id === proposalId) : undefined;
  useProposalNames(db, proposed?.proposals);
  const shownView = settledView(view, counts, tags);
  const openTagId = tagOfView(shownView);
  const read = useLiveQuery(async () => (db ? { db, view: shownView, ids: await listIds(db, shownView) } : undefined), [db, shownView]);
  // "Media" keeps its pictures until those of the next tags are read: its menu stays open, and each choice would empty the page for a moment.
  const mediaOnPage = useRef<ListView | null>(null);
  const pageView = inGrid && read !== undefined && read.view === mediaOnPage.current ? read.view : shownView;
  // undefined until the list of the open view is read: the list that was open before must not show under the new title.
  const listed = read?.db === db && read.view === pageView ? read.ids : undefined;
  useEffect(() => {
    mediaOnPage.current = inGrid && listed !== undefined ? pageView : null;
  });
  const open = useOpenBookmark(db, openId);
  const unfinished = useLiveQuery(async () => (db ? (await loadSyncRow(db)).fullCursor !== null : false), [db]);
  const { hits: keywordHits, ready } = useKeywordSearch(db, query, searchIn);
  const meaning = useMeaningSearch(
    library?.account.userId ?? null,
    searchIn.meaning || searchIn.pictureMeaning ? query : '',
    searchIn.pictureMeaning,
    connect,
  );
  const jobs = useLiveQuery(() => (db ? countTextJobs(db) : undefined), [db]);
  const picturesLeft = useLiveQuery(() => (db ? countImageJobs(db) : undefined), [db]);
  const meaningHits = useMemo(
    () => meaningInList(listed ?? [], searchIn.meaning ? meaning.hits : null, searchIn),
    [listed, meaning.hits, searchIn],
  );
  const pictureHits = useMemo(
    () => bestInList(listed ?? [], searchIn.pictureMeaning ? meaning.pictureHits : null, PICTURE_LIMITS),
    [listed, meaning.pictureHits, searchIn],
  );
  const hits = useMemo(
    () => (keywordHits === null ? null : mergeHits(keywordHits, meaningHits, pictureHits)),
    [keywordHits, meaningHits, pictureHits],
  );
  const ids = useMemo(() => (listed ? shownIds(listed, hits) : null), [listed, hits]);
  const hitsById = useMemo(() => (hits ? new Map(hits.map((hit) => [hit.bookmarkId, hit])) : null), [hits]);
  const allMedia = useLiveQuery(() => (db ? libraryMedia(db) : undefined), [db]);
  const mediaCount = useMemo(() => allMedia && [...allMedia.values()].reduce((sum, { length }) => sum + length, 0), [allMedia]);
  const media = useListMedia(allMedia, inGrid ? ids : null, mediaFilter.kind);
  // What the arrow keys go through: the bookmarks of the list that is on the page, or the pictures of the grid. null: the page has neither.
  const onPage = useMemo(
    () => (inGrid ? (media?.shown.map(mediaKey) ?? null) : proposal ? proposal.bookmarkIds : proposalsOpen ? null : ids),
    [inGrid, media?.shown, proposal, proposalsOpen, ids],
  );
  const openKey = inGrid ? openMedia && mediaKey(openMedia) : openId;
  const scope = `${proposalsOpen ? `proposals:${proposal?.id ?? ''}` : pageView}|${query.trim()}|${inGrid ? mediaFilter.kind : ''}`;
  const selection = useSelection(ids ?? NO_IDS, scope, openId);
  const { selected } = selection;
  const organize = useMemo<Organize | null>(
    () =>
      db
        ? {
            tags: tags ?? [],
            openTagId,
            actions: libraryActions({ db, openTagId, ask: setDialog, onProblem: setProblem, onUndo: setUndo, startDownload }),
          }
        : null,
    [db, tags, openTagId],
  );
  const closeDialog = useCallback(() => setDialog(null), []);

  const uncolored = tags?.some((tag) => tag.color === undefined) ?? false;
  useEffect(() => {
    if (db && uncolored) void colorTags(db);
  }, [db, uncolored]);

  const line = useSyncLine(status, counts?.all ?? 0, unfinished ?? false);
  // null until all of it is read: a library that is not read yet looks like an empty one, and that is a first run.
  const allRead = library === null || (counts !== undefined && jobs !== undefined && unfinished !== undefined);
  const progress: Progress | null =
    status && allRead
      ? { status, total: counts?.all ?? 0, unfinished: unfinished ?? false, index: meaning.state, pending: jobs?.pending ?? 0 }
      : null;
  const wasFirstRun = useRef(false);
  const firstRun = progress !== null && isFirstRun(progress, wasFirstRun.current);
  useEffect(() => {
    wasFirstRun.current = firstRun;
  });

  // The bookmark or picture that is open, or was the last one, and its place on the page.
  const lastOpen = useRef<{ key: string; at: number } | null>(null);
  useEffect(() => {
    lastOpen.current = null;
  }, [scope]);
  useEffect(() => {
    if (openKey === null || onPage === null) return;
    const at = onPage.indexOf(openKey);
    if (at >= 0) lastOpen.current = { key: openKey, at };
  }, [openKey, onPage]);
  const goTo = (id: string) => {
    const one = inGrid && media?.shown.find((each) => mediaKey(each) === id);
    if (one) setOpenMedia(one);
    else setListOpenId(id);
    setReveal({ id });
  };
  const closePost = () => {
    if (openKey !== null) setReveal({ id: openKey });
    if (inGrid) setOpenMedia(null);
    else setListOpenId(null);
  };
  const move = (step: 1 | -1) => {
    if (onPage === null || onPage.length === 0) return;
    const last = lastOpen.current;
    const from = openKey ?? last?.key;
    const at = from === undefined ? -1 : onPage.indexOf(from);
    // The bookmark that left the list has no place there: the next one took it.
    const next = at >= 0 ? at + step : last === null ? 0 : last.at + (step === 1 ? 0 : -1);
    goTo(onPage[Math.min(Math.max(next, 0), onPage.length - 1)]!);
  };
  const takeBack = () => {
    if (undo === null) return;
    setUndo(null);
    undo.restore().catch((error) => {
      console.error('Bookd could not undo a change.', error);
      setProblem(SAVE_PROBLEM);
    });
  };
  const forgetUndo = useCallback(() => setUndo(null), []);
  useShortcuts({
    search: () => {
      // The open picture lies over the search box, which takes no focus until it is gone.
      if (inGrid) flushSync(() => setOpenMedia(null));
      searchBox.current?.focus();
      searchBox.current?.select();
    },
    move,
    moveSideways: (step) => inGrid && move(step),
    tags: () => setTagsOpen(openId !== null),
    select: () => {
      if (openId !== null && !proposalsOpen && !inGrid && ids?.includes(openId)) selection.toggle(openId, false);
    },
    openOnX: () => {
      if (open) window.open(postAddress(open.bookmark), '_blank', 'noreferrer');
    },
    sidebar: toggleSidebar,
    help: () => setHelp(true),
    escape: () => {
      if (over !== null) setOver(null);
      else if (selected.length > 0) selection.clear();
      else if (openId !== null) closePost();
      else if (proposal) setProposalId(null);
      else if (query !== '') setQuery('');
    },
    undo: takeBack,
  });

  const showProposals = useCallback(() => {
    setShowing('proposals');
    setProposalId(null);
  }, []);
  // The user goes to another page. When the page changes by itself, the open post stays: a note can be half written.
  const goToList = (next: ListView) => {
    if (showing === 'proposals' || next !== listView) setListOpenId(null);
    setShowing('list');
    setListView(next);
  };
  const goToProposals = () => {
    setListOpenId(null);
    showProposals();
  };
  const goToMedia = () => {
    if (showing === 'proposals') setListOpenId(null);
    setShowing('media');
    setMediaFilter(ALL_MEDIA);
    setOpenMedia(null);
  };
  const setView = (next: ListView) => (inGrid ? setMediaFilter({ ...mediaFilter, view: next }) : goToList(next));
  const { propose, tagUntagged } = meaning;
  const organizeUntagged = useCallback(
    (kind: 'propose' | 'tag') => {
      setWorking(kind);
      setNotice(WORKING_TEXT[kind]);
      void (kind === 'propose' ? propose() : tagUntagged()).then((answer) => {
        setWorking(null);
        setNotice(organizeNotice(kind, answer));
        if (kind === 'propose' && answer !== null && answer.count > 0) showProposals();
      });
    },
    [propose, tagUntagged, showProposals],
  );
  // The line is about the list that was open when the run ended.
  useEffect(() => setNotice(null), [scope]);

  // The page leaves an empty "No longer on X" for good: a bookmark that a later sync marks must not open that list by itself.
  const goneIsEmpty = listView === 'gone' && counts?.gone === 0;
  useEffect(() => {
    if (goneIsEmpty) setListView('all');
  }, [goneIsEmpty]);

  // The same for the page of the proposals, when its last proposal goes: later proposals must not open it by themselves.
  // After a run of "Suggest tags" the page waits for its proposals, which come a moment after the answer.
  const proposalsWereOpen = useRef(false);
  useEffect(() => {
    if (proposalsWereOpen.current && !proposalsOpen && showing === 'proposals') setShowing('list');
    proposalsWereOpen.current = proposalsOpen;
  }, [proposalsOpen, showing]);

  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    toBackground({ type: 'sync/request', kind: 'auto' });
  }, []);

  useEffect(() => {
    const cameBack = () => askForCheck('dashboard');
    document.addEventListener('visibilitychange', cameBack);
    return () => document.removeEventListener('visibilitychange', cameBack);
  }, []);

  if (status === undefined || library === undefined || sidebar === undefined || widths === undefined || progress === null) return null;
  if (library === null || db === null || organize === null) {
    return (
      <div className="app app--bare">
        <main className="main">
          <FirstRun progress={progress} line={line} alone />
        </main>
      </div>
    );
  }
  if (counts === undefined) return null;

  const searching = hits !== null;
  const syncing = status.status === 'running' || status.status === 'waiting';
  // While the answer of search by meaning is on its way, a list with no hit does not say "no bookmark" yet.
  const waitsForMeaning = meaning.pending && ids?.length === 0;
  // During the first sync the page says what happens, so the "no bookmarks yet" text stays away.
  const showList = ids !== null && (searching ? ready && !waitsForMeaning : ids.length > 0 || !syncing);
  const shownMedia = showList ? media : null;
  const emptyText = searching ? emptySearchText(searchIn, meaningHits !== null || pictureHits !== null) : emptyListText(pageView);
  const off = waysOff(searchIn);
  const empty = (
    <>
      <p>{emptyText}</p>
      {searching && pageView !== 'all' && (
        <button type="button" onClick={() => setView('all')}>
          Search all bookmarks
        </button>
      )}
      {searching && off.length > 0 && (
        <>
          <p>{offText(off.map(({ name }) => name))}</p>
          <button type="button" onClick={() => setSearchIn(withWaysOn(searchIn))}>
            {off.length === 1 ? 'Turn it on' : 'Turn them on'}
          </button>
        </>
      )}
    </>
  );
  // A tag learns from three bookmarks or more.
  const canLearn = [...counts.byTag.values()].some((count) => count >= TAG_LIMITS.minTagged);
  const meaningLine = meaningText(meaning.state, jobs ?? { pending: 0, failed: 0 }, picturesLeft);
  const meaningProblem = meaning.state?.full === true || meaning.state?.model === 'error' || meaning.state?.sight?.model === 'error';
  // The card of the first run is over the lists alone.
  const cardTells = firstRun && !inGrid;
  // While the user searches, this line tells why a result can be missing.
  const tellsMeaning = meaningProblem || (searching && !firstRun && (searchIn.meaning || searchIn.pictureText || searchIn.pictureMeaning));
  const problemLine = problem !== null && (
    <p className="problem" role="alert">
      {problem}
    </p>
  );
  const undoBar = <UndoBar undo={undo} onUndo={takeBack} onGone={forgetUndo} />;
  const post = open && (
    <BookmarkPanel
      bookmark={open.bookmark}
      tagIds={open.tagIds}
      autoTagIds={open.autoTagIds}
      pictureTexts={open.pictureTexts}
      withMedia={!inGrid}
      onClose={closePost}
      tagsOpen={tagsOpen}
      onTagsOpen={setTagsOpen}
    />
  );
  const viewed = inGrid && open ? openMedia : null;
  const place = viewed && onPage ? onPage.indexOf(mediaKey(viewed)) : -1;
  const untaggedActions = showList && shownView === 'untagged' && !searching && ids.length > 0;
  const widthStyle = {
    ...(widths.sidebar !== null && { '--sidebar': `${widths.sidebar}px` }),
    ...(widths.list !== null && { '--share': widths.list }),
  } as CSSProperties;
  return (
    <OrganizeContext.Provider value={organize}>
      <div
        className="app"
        style={widthStyle}
        data-sidebar={strip ? 'strip' : 'open'}
        data-open={(inGrid ? viewed : open) ? '' : undefined}
        data-layout={inGrid ? 'media' : 'list'}
        onDragStart={(event) => {
          // A change of the page inside this event would end the drag.
          if (strip && carries(event.dataTransfer)) setTimeout(() => setOver('drag'));
        }}
        onDragEnd={() => setOver(null)}
      >
        {over === 'open' && <div className="app__shade" onClick={() => setOver(null)} />}
        <Sidebar
          counts={counts}
          tags={organize.tags}
          view={shownView}
          onView={(next) => {
            goToList(next);
            setOver(null);
          }}
          showing={proposalsOpen ? 'proposals' : inGrid ? 'media' : 'list'}
          onShow={(page) => {
            if (page === 'media') goToMedia();
            else goToProposals();
            setOver(null);
          }}
          media={mediaCount}
          onAsk={setDialog}
          onNewTag={organize.actions.newTag}
          onRename={organize.actions.renameTag}
          onDrop={(tagId, bookmarkIds) => {
            setOver(null);
            organize.actions.moveTo(bookmarkIds, tagId);
          }}
          proposals={proposed?.proposals.length ?? 0}
          handle={library.account.handle}
          shape={!strip ? 'full' : over !== null ? 'over' : 'strip'}
          onToggle={toggleSidebar}
        >
          <SyncLine
            line={line}
            meaning={cardTells || tellsMeaning ? null : meaningLine}
            strip={strip && over === null}
            onAsk={setDialog}
            onShortcuts={() => setHelp(true)}
          />
        </Sidebar>
        {!strip && (
          <Divider
            name="--sidebar"
            unit="px"
            label="Width of the sidebar"
            onSave={(sidebar) => void widthsItem.setValue({ ...widths, sidebar })}
          />
        )}
        <main className="main" inert={viewed !== null}>
          <div className="topbar">
            <div className="topbar__search">
              <SearchBox
                inputRef={searchBox}
                value={query}
                onChange={(next) => {
                  setQuery(next);
                  // The page "Suggested tags" has no search.
                  if (showing === 'proposals') goToList(listView);
                }}
                onDown={() => {
                  if (onPage?.[0] !== undefined) goTo(onPage[0]);
                }}
                searchIn={searchIn}
                onSearchIn={setSearchIn}
              />
              <Notices line={cardTells ? null : line} meaning={tellsMeaning ? meaningLine : null} />
              {job && <DownloadLine db={db} job={job} onEnd={() => setDownloading(false)} onClose={() => setJob(null)} />}
            </div>
            {inGrid && (
              <MediaHead
                media={shownMedia}
                kind={mediaFilter.kind}
                onKind={(kind) => setMediaFilter({ ...mediaFilter, kind })}
                tags={organize.tags}
                chosen={tagsOfView(shownView, organize.tags)}
                onTags={(tagIds) => setView(tagView(...tagIds))}
                onDownload={
                  downloading
                    ? undefined
                    : () => {
                        const title = listsInWords(pageView, organize.tags);
                        const from = searching ? `From the results of your search in ${title}.` : `From ${title}.`;
                        setDialog({ kind: 'download', media: media?.all ?? [], from, shown: mediaFilter.kind });
                      }
                }
              />
            )}
          </div>
          {proposalsOpen ? (
            <>
              {problemLine}
              <ProposalsView
                db={db}
                proposals={proposed.proposals}
                outside={proposed.outside}
                onOpen={setListOpenId}
                pageId={proposalId}
                onPage={setProposalId}
                openId={openId}
                reveal={reveal}
              />
            </>
          ) : inGrid ? (
            <>
              {problemLine}
              <MediaPage
                db={db}
                media={shownMedia}
                kind={mediaFilter.kind}
                empty={showList && ids.length === 0 && empty}
                scope={scope}
                openKey={openKey}
                onOpen={setOpenMedia}
                reveal={reveal}
              />
            </>
          ) : (
            <>
              <ListHead
                title={listTitle(shownView, organize.tags)}
                count={showList ? ids.length : null}
                searching={searching}
                tools={
                  untaggedActions && (
                    <>
                      <button
                        type="button"
                        className="button--quiet"
                        disabled={working !== null}
                        onClick={() => organizeUntagged('propose')}
                      >
                        <Sparkles />
                        Suggest tags
                      </button>
                      {canLearn && (
                        <button type="button" className="button--quiet" disabled={working !== null} onClick={() => organizeUntagged('tag')}>
                          <TagIcon />
                          Tag the untagged
                        </button>
                      )}
                    </>
                  )
                }
              >
                {ids !== null && shownView === 'gone' && !searching && selected.length === 0 && ids.length > 0 && (
                  <button type="button" className="button--quiet" onClick={() => setDialog({ kind: 'remove', bookmarkIds: ids })}>
                    Remove all
                  </button>
                )}
              </ListHead>
              {/* Always on the page, so that a screen reader says the text when it comes. */}
              <p className="notice" aria-live="polite">
                {notice}
              </p>
              {problemLine}
              {firstRun && !searching && <FirstRun progress={progress} line={line} />}
              {firstRun && counts.all === 0 && syncing && <Skeleton />}
              {showList && !(firstRun && ids.length === 0 && !searching) && (
                <BookmarkList
                  key={scope}
                  db={db}
                  ids={ids}
                  hits={hitsById}
                  empty={empty}
                  openId={openId}
                  onOpen={setListOpenId}
                  selection={selection}
                  dragIds={(id) => (selected.includes(id) ? selected : [id])}
                  showNotes={shownView === 'notes'}
                  reveal={reveal}
                />
              )}
            </>
          )}
          {viewed === null && undoBar}
          {ids !== null && selected.length > 0 && (
            <SelectionBar selected={selected} total={ids.length} onAll={selection.all} onClear={selection.clear} />
          )}
        </main>
        {!inGrid && (
          <>
            <Divider
              name="--share"
              unit="share"
              label="Width of the list"
              onSave={(list) => void widthsItem.setValue({ ...widths, list })}
            />
            {open ? (
              <SavedPictures db={db} bookmarkId={open.bookmark.id}>
                {post}
              </SavedPictures>
            ) : (
              <EmptyPost />
            )}
          </>
        )}
        {viewed && (
          <SavedPictures db={db} bookmarkId={viewed.bookmarkId}>
            <MediaViewer
              media={viewed}
              all={allMedia?.get(viewed.bookmarkId)?.filter((one) => one.post.id === viewed.post.id) ?? [viewed]}
              text={open?.pictureTexts.get(viewed.item.url)}
              // From the open post: the list of all media lacks the best file of a video that an older version saved.
              bestVideo={open && mediaOf(open.bookmark).find((one) => mediaKey(one) === mediaKey(viewed))?.item.bestVideo?.url}
              onPrevious={place === 0 ? undefined : () => move(-1)}
              onNext={place >= 0 && place === (onPage?.length ?? 0) - 1 ? undefined : () => move(1)}
            >
              {problemLine}
              {post}
              {undoBar}
            </MediaViewer>
          </SavedPictures>
        )}
        {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
        <LibraryDialogs
          db={db}
          account={library.account}
          ask={dialog}
          tags={organize.tags}
          counts={counts}
          onClose={closeDialog}
          onProblem={setProblem}
          onRemoved={(bookmarkIds) => {
            meaning.forget(bookmarkIds);
            selection.forget(bookmarkIds);
            setListOpenId((id) => (id !== null && bookmarkIds.includes(id) ? null : id));
            setOpenMedia((one) => (one !== null && bookmarkIds.includes(one.bookmarkId) ? null : one));
          }}
          onMerged={(fromId, intoId) => {
            const merged = (view: ListView) => viewAfterMerge(view, fromId, intoId);
            setListView(merged);
            setMediaFilter((filter) => ({ ...filter, view: merged(filter.view) }));
          }}
          preview={meaning.split}
          onDownload={(next) => {
            setJob(next);
            setDownloading(true);
          }}
          startDownload={startDownload}
        />
      </div>
    </OrganizeContext.Provider>
  );
}
