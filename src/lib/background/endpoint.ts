import { storage } from 'wxt/utils/storage';
import { BOOKMARKS_OPERATION } from '@/lib/x/names';
import { type Endpoint, parseGraphqlUrl } from '@/lib/x/request';

// Only for the browser session, so that each session asks X for its current endpoint once.
export const endpointItem = storage.defineItem<Endpoint | null>('session:endpoint', { fallback: null });
// The endpoint of the last sync that worked, for a time when X shows none. It holds nothing of the user.
export const lastEndpointItem = storage.defineItem<Endpoint | null>('local:lastEndpoint', { fallback: null });

function isJsonObject(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch {
    return false;
  }
}

// The header list of X's request also holds the session token. This is the only value that is taken from it.
export function authorizationOf(headers: { name: string; value?: string }[] | undefined): string | undefined {
  return headers?.find((header) => header.name.toLowerCase() === 'authorization')?.value;
}

export async function rememberEndpoint(details: { url: string; authorization?: string }): Promise<void> {
  const request = parseGraphqlUrl(details.url);
  if (request?.operation !== BOOKMARKS_OPERATION) return;
  const variables = request.params.get('variables') ?? '';
  if (!isJsonObject(variables)) return;

  const authorization = details.authorization ?? '';
  const known = await endpointItem.getValue();
  await endpointItem.setValue({
    queryId: request.queryId,
    operation: request.operation,
    variables,
    features: request.params.get('features') ?? '',
    fieldToggles: request.params.get('fieldToggles') ?? '',
    bearer: authorization.startsWith('Bearer ') ? authorization : (known?.bearer ?? ''),
  });
}
