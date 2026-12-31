import { ArrowLeft, ExternalLink, FolderInput, Plus, Tag as TagIcon, Trash2, X } from 'lucide-react';
import { useMemo } from 'react';
import { isXMediaAddress } from '@/lib/images/pictures-of';
import type { Article, Author, Bookmark, Link, QuotedPost } from '@/lib/model';
import { Avatar } from './Avatar';
import { hostOf, isWebAddress, postAddress, postDate } from './format';
import { MediaBlock, type MediaContext } from './MediaBlock';
import { Note } from './Note';
import { tagToLeave, useOrganize } from './organize';
import { textParts } from './rich-text';
import { TagChip } from './TagChip';
import { TagCheckMenu, TagPickMenu } from './TagMenu';
import { Tip } from './Tip';
import { XImage } from './XImage';

function RichText({ text, links }: { text: string; links: Link[] }) {
  return (
    <p className="panel__text">
      {textParts(text, links).map((part, i) =>
        part.href === null ? (
          part.text
        ) : (
          <a key={i} href={part.href} target="_blank" rel="noreferrer">
            {part.text}
          </a>
        ),
      )}
    </p>
  );
}

function Card({ link }: { link: Link }) {
  return (
    <a className={link.cardImageSquare ? 'card card--side' : 'card'} href={link.expandedUrl} target="_blank" rel="noreferrer">
      {isXMediaAddress(link.cardImageUrl) && <XImage url={link.cardImageUrl} alt="" />}
      <span className="card__body">
        <span className="panel__meta">{hostOf(link.expandedUrl) ?? link.displayUrl}</span>
        <strong>{link.cardTitle}</strong>
        {link.cardDescription !== '' && <span className="card__words">{link.cardDescription}</span>}
      </span>
    </a>
  );
}

function Links({ links, text }: { links: Link[]; text: string }) {
  const cards = links.filter((link) => link.cardTitle !== '' && isWebAddress(link.expandedUrl));
  // A link that is in the text is a link there already.
  const apart = links.filter((link) => !cards.includes(link) && !text.includes(link.expandedUrl));
  return (
    <>
      {cards.map((link) => (
        <Card key={link.url} link={link} />
      ))}
      {apart.length > 0 && (
        <ul className="panel__list">
          {apart.map((link) => (
            <li key={link.url}>
              {isWebAddress(link.expandedUrl) ? (
                <a href={link.expandedUrl} target="_blank" rel="noreferrer">
                  {link.displayUrl}
                </a>
              ) : (
                <span>{link.displayUrl}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ArticleBlock({ article }: { article: Article }) {
  return (
    <div className="panel__block">
      {isXMediaAddress(article.coverUrl) && <XImage className="panel__cover" url={article.coverUrl} alt="" />}
      <span className="label">Article</span>
      <p className="panel__title">{article.title}</p>
      {article.previewText !== '' && <p className="panel__text">{article.previewText}</p>}
    </div>
  );
}

function AuthorLine({ author, createdAt }: { author: Author; createdAt: number }) {
  return (
    <div className="panel__author">
      <Avatar author={author} className="panel__avatar" />
      <div>
        <strong>{author.name}</strong>
        <div className="panel__meta">{`@${author.handle} · ${postDate(createdAt)}`}</div>
      </div>
    </div>
  );
}

// media: null leaves the pictures and videos out.
function PostBody({ post, media }: { post: QuotedPost; media: MediaContext | null }) {
  return (
    <>
      {post.text !== '' && <RichText text={post.text} links={post.links} />}
      {/* The key starts the gallery at the first picture for another post. */}
      {media && <MediaBlock key={post.id} post={post} context={media} />}
      {post.article && <ArticleBlock article={post.article} />}
      <Links links={post.links} text={post.text} />
    </>
  );
}

interface BookmarkPanelProps {
  bookmark: Bookmark;
  tagIds: string[];
  // Those of the tags that Bookd added by itself.
  autoTagIds?: string[];
  pictureTexts?: ReadonlyMap<string, string>;
  // false: the page shows the pictures and videos itself.
  withMedia?: boolean;
  onClose(): void;
  // The page opens the tag menu too: the key "t".
  tagsOpen: boolean;
  onTagsOpen(open: boolean): void;
}

const NO_TAGS: string[] = [];
const NO_TEXTS: ReadonlyMap<string, string> = new Map();

export function BookmarkPanel({
  bookmark,
  tagIds,
  autoTagIds = NO_TAGS,
  pictureTexts = NO_TEXTS,
  withMedia = true,
  onClose,
  tagsOpen,
  onTagsOpen,
}: BookmarkPanelProps) {
  const { tags, openTagId, actions } = useOrganize();
  const own = useMemo(() => new Set(tagIds), [tagIds]);
  const automatic = useMemo(() => new Set(autoTagIds), [autoTagIds]);
  const from = tagToLeave(own, openTagId);
  const { author, quoted } = bookmark;
  const ids = [bookmark.id];
  const media = withMedia ? { bookmarkId: bookmark.id, texts: pictureTexts } : null;
  const check = {
    tags,
    checked: own,
    onToggle: (tagId: string, on: boolean) => (on ? actions.addTag(ids, tagId) : actions.removeTag(ids, tagId)),
    onNew: (name: string) => actions.newTag(name, (tagId) => actions.addTag(ids, tagId)),
  };
  return (
    <aside className="panel" aria-label="Bookmark">
      <div className="panel__tools">
        <button type="button" className="button--quiet panel__back" onClick={onClose}>
          <ArrowLeft />
          Back
        </button>
        <TagCheckMenu {...check} label="Tag" icon={<TagIcon />} open={tagsOpen} onOpenChange={onTagsOpen} />
        {from !== null && (
          <TagPickMenu
            label="Move to"
            icon={<FolderInput />}
            tags={tags.filter((tag) => tag.id !== from)}
            onPick={(tagId) => actions.moveTo(ids, tagId, from)}
            onNew={(name) => actions.newTag(name, (tagId) => actions.moveTo(ids, tagId, from))}
          />
        )}
        <a className="button--quiet" href={postAddress(bookmark)} target="_blank" rel="noreferrer">
          <ExternalLink />
          Open on X
        </a>
        <Tip text="Remove from library">
          <button
            type="button"
            className="button--icon button--remove panel__remove"
            aria-label="Remove from library"
            onClick={() => actions.ask({ kind: 'remove', bookmarkIds: ids })}
          >
            <Trash2 />
          </button>
        </Tip>
        <Tip text="Close the post">
          <button type="button" className="button--icon panel__close" aria-label="Close the post" onClick={onClose}>
            <X />
          </button>
        </Tip>
      </div>
      {/* The key starts another bookmark at its top. It also gives it its own note field: the field of the last one saves its text when it leaves. */}
      <div className="panel__body" key={bookmark.id} tabIndex={-1}>
        <div className="panel__column">
          <AuthorLine author={author} createdAt={bookmark.createdAt} />
          {bookmark.onX === 0 && <span className="label">No longer on X</span>}
          <PostBody post={bookmark} media={media} />
          {quoted && (
            <div className="panel__block">
              <AuthorLine author={quoted.author} createdAt={quoted.createdAt} />
              <PostBody post={quoted} media={media} />
            </div>
          )}
          {bookmark.communityNote && (
            <div className="panel__block">
              <span className="label">Community note</span>
              <RichText text={bookmark.communityNote} links={[]} />
            </div>
          )}
          <section className="panel__tags" aria-label="Tags">
            {tags.map((tag) =>
              own.has(tag.id) ? (
                <TagChip key={tag.id} tag={tag} auto={automatic.has(tag.id)} onRemove={() => actions.removeTag(ids, tag.id)} />
              ) : null,
            )}
            <TagCheckMenu {...check} label="Add tag" icon={<Plus />} />
          </section>
          <Note saved={bookmark.note} onSave={(note) => actions.setNote(bookmark.id, note)} />
        </div>
      </div>
    </aside>
  );
}
