import { Tooltip } from '@base-ui/react/tooltip';
import type { ReactElement, ReactNode } from 'react';

interface Hint {
  text?: string;
  // Without it, the hint is below the button.
  side?: 'right';
}

const tips = Tooltip.createHandle<Hint>();

// Goes around the page: one tooltip serves every Tip in it.
export function Tips({ children }: { children: ReactNode }) {
  return (
    <Tooltip.Provider delay={200}>
      {children}
      <Tooltip.Root
        handle={tips}
        disableHoverablePopup
        onOpenChange={(open, { reason, trigger, cancel }) => {
          // The focus also comes back from a menu that closes: the hint would then stay without the mouse.
          if (open && (reason === 'trigger-focus' || trigger?.matches('[aria-haspopup][aria-expanded="true"]'))) cancel();
        }}
      >
        {({ payload }) => (
          <Tooltip.Portal>
            <Tooltip.Positioner className="tip__place" side={payload?.side ?? 'bottom'} sideOffset={6} collisionPadding={8}>
              <Tooltip.Popup className="tip">{payload?.text}</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        )}
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

// The hint of a button that shows only an icon. The button still needs its name for a screen reader.
export function Tip({ text, side, children }: Hint & { children: ReactElement }) {
  return <Tooltip.Trigger handle={tips} payload={{ text, side }} disabled={text === undefined} render={children} />;
}
