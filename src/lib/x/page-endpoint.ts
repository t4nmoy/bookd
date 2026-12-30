import { BOOKMARKS_DATA_URL, TIMELINE_OPERATION } from './names';
import type { Endpoint } from './request';

// Quotes inside a string of the page's data are escaped, so the text of a post cannot match these.
const QUERY = new RegExp(`\\bid:"([\\w-]+)",name:"${TIMELINE_OPERATION}",variables:(?:\\$R\\[\\d+\\]=)?\\{([^{}]*)\\}`);
const TOKEN = /(?<!\\)"[Aa]uthorization":\s*"(Bearer [\w%-]+)"/;
const VARIABLE = /^"?([\w$]+)"?:(!0|!1|null|-?\d+|"[^"\\]*")$/;

// The data is written as JavaScript, not as JSON: !0 is true.
function variablesJson(source: string): string | null {
  const variables: Record<string, unknown> = {};
  for (const part of source.split(',')) {
    const [, name, value] = VARIABLE.exec(part) ?? [];
    if (name === undefined || value === undefined) return null;
    variables[name] = value === '!0' ? true : value === '!1' ? false : JSON.parse(value);
  }
  return JSON.stringify(variables);
}

export function readPageEndpoint(html: string): Endpoint | null {
  const [, queryId, source] = QUERY.exec(html) ?? [];
  const bearer = TOKEN.exec(html)?.[1];
  const variables = source === undefined ? null : variablesJson(source);
  if (queryId === undefined || bearer === undefined || variables === null) return null;
  return { queryId, operation: TIMELINE_OPERATION, variables, features: '', fieldToggles: '', bearer };
}

export async function fetchPageEndpoint(get: typeof fetch = (input, init) => fetch(input, init)): Promise<Endpoint | null> {
  try {
    const response = await get(BOOKMARKS_DATA_URL, { credentials: 'include' });
    return response.ok ? readPageEndpoint(await response.text()) : null;
  } catch {
    return null;
  }
}
