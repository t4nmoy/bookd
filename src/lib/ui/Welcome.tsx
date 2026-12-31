import { Bookmark, Download, KeyRound, Laptop } from 'lucide-react';
import type { ReactNode } from 'react';
import { agreedItem } from '@/lib/consent';
import { useStoredItem } from './stored';

const PRIVACY_POLICY = 'https://github.com/t4nmoy/bookd/blob/master/PRIVACY.md';

// PRIVACY.md and the forms of the Chrome Web Store (docs/store/README.md) say the same.
const FACTS = [
  {
    Icon: Bookmark,
    title: 'It reads your bookmarks from X',
    text: 'The posts with their authors, pictures and links, and which X account is logged in. While Chrome runs, Bookd also notices when you bookmark a post, and it looks for new bookmarks when you open X.',
  },
  {
    Icon: KeyRound,
    title: 'It uses your X login for that',
    text: "Each request to x.com needs X's security token. Bookd never stores it, and sends it to x.com only.",
  },
  {
    Icon: Laptop,
    title: 'Your library stays in this browser',
    text: 'There is no Bookd account, no server and no analytics. Bookd sends your posts, tags, notes and searches to nobody.',
  },
  {
    Icon: Download,
    title: 'It downloads a search model, once',
    text: '110 MB from Hugging Face, which sees your IP address and nothing about your bookmarks.',
  },
];

// In the place of the page until the user agrees.
export function Welcome({ children }: { children: ReactNode }) {
  const agreed = useStoredItem(agreedItem);
  if (agreed === undefined) return null;
  if (agreed) return children;
  return (
    <div className="app app--bare">
      <main className="main welcome">
        <h1 className="welcome__title">Welcome to Bookd</h1>
        <p>
          Bookd copies your X bookmarks into a library in this browser, so that you can search and organize them. This is what it does with
          your data:
        </p>
        <ul className="welcome__facts">
          {FACTS.map(({ Icon, title, text }) => (
            <li key={title}>
              <Icon />
              <div>
                <h2>{title}</h2>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="welcome__actions">
          <button type="button" className="button--main" onClick={() => void agreedItem.setValue(true)}>
            Agree and load my bookmarks
          </button>
          <a href={PRIVACY_POLICY} target="_blank" rel="noreferrer">
            Privacy policy
          </a>
        </div>
        <p className="welcome__end">To delete your library, remove Bookd from Chrome.</p>
      </main>
    </div>
  );
}
