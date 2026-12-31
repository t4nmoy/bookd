import { Menu } from '@base-ui/react/menu';
import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { PICTURE_MODEL } from '@/lib/embed/model';
import { isDownloaded } from '@/lib/embed/model-cache';
import { SEARCH_WAYS, waysOff } from './search-ways';
import type { SearchIn } from './settings';
import { Tip } from './Tip';

// Asks the browser again at each opening of the menu and at each choice: the download goes on meanwhile.
function useDownloadAhead(menuOpen: boolean, wanted: boolean): boolean {
  const [answer, setAnswer] = useState<{ wanted: boolean; ahead: boolean } | null>(null);
  useEffect(() => {
    let current = true;
    void isDownloaded(PICTURE_MODEL)
      .catch((error) => {
        console.error('Bookd could not look for the files of the model that sees pictures.', error);
        return false;
      })
      .then((downloaded) => current && setAnswer({ wanted, ahead: !downloaded }));
    return () => {
      current = false;
    };
  }, [menuOpen, wanted]);
  // An answer from before the last choice can be too old.
  return !wanted && answer?.wanted === wanted && answer.ahead;
}

export function SearchInMenu({ value, onChange }: { value: SearchIn; onChange(value: SearchIn): void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const downloadAhead = useDownloadAhead(open, value.pictureMeaning);
  const on = SEARCH_WAYS.filter(({ way }) => value[way]).length;
  const someOff = waysOff(value).length > 0;
  const label = someOff ? 'Search in (some are off)' : 'Search in';
  return (
    // Not modal: one click in the search box closes the menu and starts the typing.
    <Menu.Root modal={false} onOpenChange={setOpen}>
      <Tip text={label}>
        <Menu.Trigger className="button--icon find__ways" aria-label={label} data-off={someOff || undefined}>
          <SlidersHorizontal />
        </Menu.Trigger>
      </Tip>
      <Menu.Portal>
        <Menu.Positioner className="menu__place" align="end" sideOffset={8}>
          <Menu.Popup className="menu menu--ways">
            <Menu.Group>
              <Menu.GroupLabel className="menu__label">Search in</Menu.GroupLabel>
              {SEARCH_WAYS.map(({ way, name, does, cost }) => {
                // With every way off, no search finds anything.
                const last = value[way] && on === 1;
                return (
                  <Menu.CheckboxItem
                    key={way}
                    className="menu__item checkline"
                    aria-label={name}
                    aria-describedby={`${id}${way}`}
                    checked={value[way]}
                    onCheckedChange={(checked) => onChange({ ...value, [way]: checked })}
                    disabled={last}
                  >
                    <input type="checkbox" checked={value[way]} readOnly tabIndex={-1} aria-hidden="true" />
                    <span>{name}</span>
                    <small id={`${id}${way}`}>
                      {last ? 'At least one has to stay on' : does}
                      {cost !== undefined && downloadAhead && (
                        <>
                          <br />
                          {cost}
                        </>
                      )}
                    </small>
                  </Menu.CheckboxItem>
                );
              })}
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
