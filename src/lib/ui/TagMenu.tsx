import { Combobox } from '@base-ui/react/combobox';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { type CSSProperties, type ReactNode, useMemo, useRef, useState } from 'react';
import { TAG_NAME_MAX } from '@/lib/db/tags';
import type { Tag } from '@/lib/model';
import { Ribbon } from './Ribbon';
import { type TagChoice, choiceOf, tagChoices } from './tag-choices';
import { Tip } from './Tip';

interface ButtonProps {
  label: string;
  icon?: ReactNode;
  after?: ReactNode;
  // The label is then a hint, and the button shows the icon alone.
  iconOnly?: boolean;
  // Says more than the label.
  hint?: string;
  className?: string;
}

function MenuButton({ label, icon, after, iconOnly = false, hint, className = '', disabled }: ButtonProps & { disabled?: boolean }) {
  return (
    <Tip text={iconOnly ? label : hint}>
      <Combobox.Trigger
        className={`${iconOnly ? 'button--icon' : 'button--quiet'} ${className}`}
        role="button"
        aria-label={iconOnly ? label : undefined}
        disabled={disabled}
      >
        {icon}
        {!iconOnly && <span className="menu__name">{label}</span>}
        {after}
      </Combobox.Trigger>
    </Tip>
  );
}

interface TagMenuProps {
  label: string;
  // What opens the menu. It has a Combobox.Trigger.
  trigger: ReactNode;
  layerClass?: string;
  tags: Tag[];
  // With it, the menu shows check marks and stays open after a choice.
  checked?: ReadonlySet<string>;
  // With it, the menu shows a check mark at this tag, and closes after a choice.
  picked?: Tag;
  onChoose(choice: TagChoice): void;
  canMake: boolean;
  // With it, the page opens and closes the menu.
  open?: boolean;
  onOpenChange?(open: boolean): void;
  // With it, the focus goes there when the menu closes, and not to the button of the menu. false: nowhere.
  finalFocus?(): HTMLElement | false;
}

const isSame = (a: TagChoice, b: TagChoice) => a.tag?.id === b.tag?.id;

function TagMenu({ label, trigger, layerClass, tags, checked, picked, onChoose, canMake, open, onOpenChange, finalFocus }: TagMenuProps) {
  const [typed, setTyped] = useState('');
  const popup = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // The height of the menu with every tag in it.
  const [fullHeight, setFullHeight] = useState(0);
  const choices = useMemo(() => tagChoices(tags, typed, canMake), [tags, typed, canMake]);
  const chosen = useMemo(() => (checked ? tags.filter((tag) => checked.has(tag.id)).map(choiceOf) : []), [tags, checked]);
  const withChecks = checked !== undefined || picked !== undefined;
  const parts = (
    <>
      {trigger}
      <Combobox.Portal className={layerClass}>
        <Combobox.Positioner className="menu__place" align="start" sideOffset={4}>
          <Combobox.Popup
            className="menu tagmenu"
            style={{ '--full-height': `${fullHeight}px` } as CSSProperties}
            ref={popup}
            aria-label={label}
            // Not left to the library: it waits a frame, and Chrome then shows the hidden page to a screen reader again.
            initialFocus={(openedBy) => {
              (openedBy === 'touch' ? popup : field).current?.focus({ preventScroll: true });
              return false;
            }}
            finalFocus={finalFocus}
          >
            <Combobox.Input
              className="tagmenu__field"
              ref={field}
              aria-label={canMake ? 'Find or create a tag' : 'Find a tag'}
              placeholder={canMake ? 'Find or create a tag' : 'Find a tag'}
              maxLength={TAG_NAME_MAX}
              spellCheck={false}
            />
            <Combobox.Empty className="tagmenu__empty">
              {tags.length === 0 ? 'No tags yet. Type a name to make one.' : 'No tag has this name.'}
            </Combobox.Empty>
            <Combobox.List className="tagmenu__list">
              {(choice: TagChoice) => (
                <Combobox.Item className={`menu__item${withChecks ? ' menu__item--check' : ''}`} key={choice.tag?.id ?? ''} value={choice}>
                  {withChecks && (
                    <Combobox.ItemIndicator className="menu__check">
                      <Check />
                    </Combobox.ItemIndicator>
                  )}
                  {choice.tag ? <Ribbon tag={choice.tag} /> : <Plus />}
                  <span className="menu__name">{choice.tag ? choice.name : `Create "${choice.name}"`}</span>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </>
  );
  const shared = {
    items: choices,
    filter: null,
    isItemEqualToValue: isSame,
    itemToStringLabel: (choice: TagChoice) => choice.name,
    inputValue: typed,
    onInputValueChange: (next: string, { reason }: { reason: string }) => {
      if (reason !== 'input-change') return;
      if (typed === '') setFullHeight(popup.current?.offsetHeight ?? 0);
      setTyped(next);
    },
    autoHighlight: true,
    modal: true,
    open,
  };
  const choose = (choice: TagChoice | null | undefined, reason: string) => {
    // Letters typed on the closed button pick nothing.
    if (!choice || reason !== 'item-press') return;
    setTyped('');
    onChoose(choice);
  };
  const opened = (next: boolean, details: { reason: string; cancel(): void }) => {
    // A letter typed while the menu closes would open it again, and a choice would close a menu with check marks.
    if (next ? details.reason === 'input-change' : checked && details.reason === 'item-press') {
      details.cancel();
      return;
    }
    if (next) setTyped('');
    onOpenChange?.(next);
  };
  if (!checked) {
    return (
      <Combobox.Root<TagChoice>
        {...shared}
        value={picked ? choiceOf(picked) : null}
        onValueChange={(choice, { reason }) => choose(choice, reason)}
        onOpenChange={opened}
      >
        {parts}
      </Combobox.Root>
    );
  }
  return (
    <Combobox.Root<TagChoice, true>
      {...shared}
      multiple
      value={chosen}
      onValueChange={(next, { reason }) =>
        choose(
          next.find((choice) => !chosen.some((old) => isSame(old, choice))) ??
            chosen.find((old) => !next.some((choice) => isSame(old, choice))),
          reason,
        )
      }
      onOpenChange={opened}
    >
      {parts}
    </Combobox.Root>
  );
}

interface TagPickMenuProps extends ButtonProps {
  tags: Tag[];
  onPick(tagId: string): void;
  // With it, the menu can make a tag of the typed name.
  onNew?(name: string): void;
}

export function TagPickMenu({ tags, onPick, onNew, ...button }: TagPickMenuProps) {
  return (
    <TagMenu
      label={button.label}
      trigger={<MenuButton {...button} disabled={tags.length === 0 && !onNew} />}
      tags={tags}
      canMake={onNew !== undefined}
      onChoose={({ tag, name }) => (tag ? onPick(tag.id) : onNew?.(name))}
    />
  );
}

interface TagCheckMenuProps extends ButtonProps, Pick<TagMenuProps, 'open' | 'onOpenChange' | 'finalFocus'> {
  tags: Tag[];
  checked: ReadonlySet<string>;
  onToggle(tagId: string, on: boolean): void;
  // With it, the menu can make a tag of the typed name.
  onNew?(name: string): void;
}

export function TagCheckMenu({ tags, checked, onToggle, onNew, open, onOpenChange, finalFocus, ...button }: TagCheckMenuProps) {
  return (
    <TagMenu
      label={button.label}
      trigger={<MenuButton {...button} />}
      tags={tags}
      checked={checked}
      canMake={onNew !== undefined}
      onChoose={({ tag, name }) => (tag ? onToggle(tag.id, !checked.has(tag.id)) : onNew?.(name))}
      open={open}
      onOpenChange={onOpenChange}
      finalFocus={finalFocus}
    />
  );
}

interface TagFieldProps {
  label: string;
  tags: Tag[];
  picked: Tag | undefined;
  onPick(tagId: string): void;
}

// A field of a dialog that holds one tag.
export function TagField({ label, tags, picked, onPick }: TagFieldProps) {
  return (
    <TagMenu
      label={label}
      trigger={
        <div className="tagfield">
          <Combobox.Label className="tagfield__label">{label}</Combobox.Label>
          <Combobox.Trigger className="tagfield__button" disabled={tags.length === 0}>
            {picked && <Ribbon tag={picked} />}
            <span className="menu__name">{picked?.name ?? 'Choose a tag'}</span>
            <ChevronDown />
          </Combobox.Trigger>
        </div>
      }
      layerClass="tagfield__layer"
      tags={tags}
      picked={picked}
      canMake={false}
      onChoose={({ tag }) => tag && onPick(tag.id)}
    />
  );
}
