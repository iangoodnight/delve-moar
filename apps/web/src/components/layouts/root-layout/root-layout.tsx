import type { ReactElement, ReactNode } from 'react';

import { Container, Grid } from '@/components/ui/layout';
import { ScrollArea } from '@/components/ui/scroll-area';

import { BackToTop } from './back-to-top';
import styles from './root-layout.module.css';
import { SiteHeader } from './site-header';

// back-to-top moves focus here after the jump
const MAIN_ID = 'main-content';

interface RootLayoutProps {
  readonly children: Readonly<ReactNode>;
}

export function RootLayout({
  children,
}: Readonly<RootLayoutProps>): ReactElement {
  return (
    <Grid rows="auto 1fr">
      <SiteHeader />
      <ScrollArea>
        <Container pt="4" px={{ initial: '2', xs: '4', lg: '0' }} size="4">
          <main className={styles['main']} id={MAIN_ID} tabIndex={-1}>
            {children}
          </main>
        </Container>
      </ScrollArea>
      <BackToTop focusTargetId={MAIN_ID} />
    </Grid>
  );
}
