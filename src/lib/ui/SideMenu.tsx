import { Menu } from '@base-ui/react/menu';
import { Check, Ellipsis } from 'lucide-react';
import { toBackground } from '@/lib/sync/to-background';
import { type Theme, themeItem } from './settings';
import { useStoredItem } from './stored';
import { Tip } from './Tip';

const THEMES: [Theme, string][] = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

export function SideMenu({ busy, onShortcuts }: { busy: boolean; onShortcuts(): void }) {
  const theme = useStoredItem(themeItem) ?? 'system';
  return (
    <Menu.Root>
      <Tip text="More">
        <Menu.Trigger className="button--icon" aria-label="More">
          <Ellipsis />
        </Menu.Trigger>
      </Tip>
      <Menu.Portal>
        <Menu.Positioner className="menu__place" side="top" align="start" sideOffset={4}>
          <Menu.Popup className="menu">
            <Menu.Item className="menu__item" disabled={busy} onClick={() => toBackground({ type: 'sync/request', kind: 'full' })}>
              Sync everything
            </Menu.Item>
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
            <Menu.Item className="menu__item" onClick={onShortcuts}>
              Keyboard shortcuts
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
