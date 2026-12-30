import { Search, X } from 'lucide-react';
import type { RefObject } from 'react';
import { SearchInMenu } from './SearchInMenu';
import type { SearchIn } from './settings';
import { Tip } from './Tip';

interface SearchBoxProps {
  value: string;
  onChange(value: string): void;
  inputRef: RefObject<HTMLInputElement | null>;
  onDown?(): void;
  searchIn: SearchIn;
  onSearchIn(value: SearchIn): void;
}

function placeholder({ postWords, pictureText, meaning, pictureMeaning }: SearchIn): string {
  if (!meaning && !pictureMeaning) return 'Search words';
  return postWords || pictureText ? 'Search words or meaning' : 'Search by meaning';
}

export function SearchBox({ value, onChange, inputRef, onDown, searchIn, onSearchIn }: SearchBoxProps) {
  return (
    <div className="find">
      <label className="find__label">
        <Search />
        <input
          ref={inputRef}
          type="search"
          aria-label="Search your bookmarks"
          placeholder={placeholder(searchIn)}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              onDown?.();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              if (value === '') event.currentTarget.blur();
              else onChange('');
            }
          }}
        />
      </label>
      {value === '' ? (
        <kbd aria-hidden="true">/</kbd>
      ) : (
        <Tip text="Clear the search">
          <button
            type="button"
            className="button--icon"
            aria-label="Clear the search"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
          >
            <X />
          </button>
        </Tip>
      )}
      <SearchInMenu value={searchIn} onChange={onSearchIn} />
    </div>
  );
}
