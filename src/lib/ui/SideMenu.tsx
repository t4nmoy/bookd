import { Menu } from '@base-ui/react/menu';
import { Check, Ellipsis } from 'lucide-react';
import { toBackground } from '@/lib/sync/to-background';
import type { DialogAsk } from './actions';
import { type Theme, themeItem } from './settings';
import { useStoredItem } from './stored';
import { Tip } from './Tip';
import { useAfterMenu } from './use-after-menu';

const THEMES: [Theme, string][] = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

interface SideMenuProps {
  busy: boolean;
  onAsk?(dialog: DialogAsk): void;
  onShortcuts(): void;
}

export function SideMenu({ busy, onAsk, onShortcuts }: SideMenuProps) {
  const after = useAfterMenu();
  const theme = useStoredItem(themeItem) ?? 'system';
  return (
    <Menu.Root {...after.root}>
      <Tip text="More">
        <Menu.Trigger className="button--icon" aria-label="More">
          <Ellipsis />
        </Menu.Trigger>
      </Tip>
      <Menu.Portal>
        <Menu.Positioner className="menu__place" side="top" align="start" sideOffset={4}>
          <Menu.Popup className="menu" {...after.popup}>
            <Menu.Item className="menu__item" disabled={busy} onClick={() => toBackground({ type: 'sync/request', kind: 'full' })}>
              Sync everything
            </Menu.Item>
            {onAsk && (
              <>
                <Menu.Separator className="menu__line" />
                <Menu.Item className="menu__item" onClick={() => after.then(() => onAsk({ kind: 'export' }))}>
                  Export library
                </Menu.Item>
                <Menu.Item className="menu__item" onClick={() => after.then(() => onAsk({ kind: 'import' }))}>
                  Import library
                </Menu.Item>
              </>
            )}
            <Menu.Separator className="menu__line" />
            <Menu.RadioGroup value={theme} onValueChange={(next: Theme) => void themeItem.setValue(next)}>
              <Menu.Group>
                <Menu.GroupLabel className="menu__label">Theme</Menu.GroupLabel>
                {THEMES.map(([value, name]) => (
                  <Menu.RadioItem className="menu__item menu__item--check" key={value} value={value} closeOnClick>
                    <Menu.RadioItemIndicator className="menu__check">
                      <Check />
                    </Menu.RadioItemIndicator>
                    {name}
                  </Menu.RadioItem>
                ))}
              </Menu.Group>
            </Menu.RadioGroup>
            <Menu.Separator className="menu__line" />
            <Menu.Item className="menu__item" onClick={() => after.then(onShortcuts)}>
              Keyboard shortcuts
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
