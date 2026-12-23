import type { ReactElement } from 'react';

import { AppProvider } from './provider';
import { AppRouter } from './router';

export function App(): ReactElement {
  return (
    <AppProvider>
      <AppRouter />
    </AppProvider>
  );
}
