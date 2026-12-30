import { BOOKMARKS_OPERATION, TIMELINE_OPERATION } from './names';

// What X's own Bookmarks request or X's bookmarks page shows. bearer is the token of X's web client, the same for every user.
export interface Endpoint {
  queryId: string;
  operation: string;
  variables: string;
  features: string;
  fieldToggles: string;
  bearer: string;
}

// Only plain names pass, so an address that this check accepts cannot lead to another path of X.
const GRAPHQL_PATH = /^\/i\/api\/graphql\/([\w-]+)\/(\w+)$/;

export function parseGraphqlUrl(url: string): { queryId: string; operation: string; params: URLSearchParams } | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  const match = GRAPHQL_PATH.exec(parsed.pathname);
  if (parsed.origin !== 'https://x.com' || !match) return null;
  return { queryId: match[1]!, operation: match[2]!, params: parsed.searchParams };
}

export function isBookmarksUrl(url: string): boolean {
  const operation = parseGraphqlUrl(url)?.operation;
  return operation === BOOKMARKS_OPERATION || operation === TIMELINE_OPERATION;
}

export function buildBookmarksUrl(endpoint: Endpoint, cursor: string | null): string {
  // Every other variable stays as X sent it, so the page size is X's own.
  const variables = JSON.parse(endpoint.variables) as Record<string, unknown>;
  if (cursor === null) delete variables.cursor;
  else variables.cursor = cursor;
  const query = [`variables=${encodeURIComponent(JSON.stringify(variables))}`];
  if (endpoint.features !== '') query.push(`features=${encodeURIComponent(endpoint.features)}`);
  if (endpoint.fieldToggles !== '') query.push(`fieldToggles=${encodeURIComponent(endpoint.fieldToggles)}`);
  return `https://x.com/i/api/graphql/${endpoint.queryId}/${endpoint.operation}?${query.join('&')}`;
}
