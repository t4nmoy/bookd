import { filesAtSize } from './pictures-of';

const ANSWER_LIMIT_MS = 30_000;

// X gave no file and did not say that it is gone.
export class NoAnswer extends Error {
  // true: X answered and refused this file. false: the network is away, or X asks to wait.
  readonly refused: boolean;

  constructor(message: string, refused: boolean) {
    super(message);
    this.refused = refused;
  }
}

export type Ask = (url: string, init: RequestInit) => Promise<Response>;

export const askX: Ask = (address, init) => fetch(address, init);

// The answer for the first of these files that X has. null: X has none of them.
export async function askForFile(
  files: string[],
  kind: 'image/' | 'video/',
  ask: Ask,
  signal: () => AbortSignal,
): Promise<Response | null> {
  for (const address of files) {
    try {
      const answer = await ask(address, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: signal() });
      if (answer.status === 404 || answer.status === 410) continue;
      if (!answer.ok || !answer.headers.get('content-type')?.startsWith(kind)) {
        throw new NoAnswer(`X answered with status ${answer.status}.`, answer.status !== 429);
      }
      return answer;
    } catch (error) {
      throw error instanceof NoAnswer ? error : new NoAnswer(String(error), false);
    }
  }
  return null;
}

// At 1,200 px, which is large enough for small text. null: X no longer has the picture.
export async function fetchPicture(url: string, ask: Ask = askX): Promise<Blob | null> {
  const answer = await askForFile(filesAtSize(url, 'medium'), 'image/', ask, () => AbortSignal.timeout(ANSWER_LIMIT_MS));
  try {
    return answer && (await answer.blob());
  } catch (error) {
    throw new NoAnswer(String(error), false);
  }
}
