// Node also loads this file outside Vite (tools/), so it imports only types.
import type { Article, Post } from '@/lib/model';

function articleParts(article: Article | null): string[] {
  return article ? [article.title, article.previewText] : [];
}

const authorOf = (post: Post) => `${post.author.name} @${post.author.handle}`;

function contentParts(post: Post): string[] {
  const parts = [post.text, ...articleParts(post.article)];
  const quoted = post.quoted;
  if (quoted) {
    const who = `${quoted.author.name} @${quoted.author.handle}`;
    parts.push(quoted.text ? `${who}: ${quoted.text}` : who, ...articleParts(quoted.article));
  }
  parts.push(...post.media.map((item) => item.alt), ...(quoted?.media ?? []).map((item) => item.alt));
  for (const link of post.links) parts.push(link.cardTitle, link.cardDescription);
  return parts.filter((part) => part !== '');
}

// What a post says, without its author.
export function contentText(post: Post): string {
  return contentParts(post).join('\n');
}

export function mainText(post: Post): string {
  return [authorOf(post), ...contentParts(post)].join('\n');
}

// The same parts for the model, with the author last. Measured on made-up posts: the model then ranks a post more by what it says.
export function meaningText(post: Post): string {
  return [...contentParts(post), authorOf(post)].join('\n');
}
