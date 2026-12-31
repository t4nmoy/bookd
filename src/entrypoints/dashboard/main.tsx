import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/lib/ui/App';
import { followTheme } from '@/lib/ui/settings';
import { Tips } from '@/lib/ui/Tip';
import { Welcome } from '@/lib/ui/Welcome';

const start = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Tips>
        <Welcome>
          <App />
        </Welcome>
      </Tips>
    </StrictMode>,
  );

// The theme comes first, so that the page does not start in the wrong colours.
void followTheme().then(start, start);
