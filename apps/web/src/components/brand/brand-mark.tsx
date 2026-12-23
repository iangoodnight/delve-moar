import type { ReactElement, ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { Box } from '@/components/ui/layout';
import type { TextProps } from '@/components/ui/typography';
import { Text } from '@/components/ui/typography';
import { VisuallyHidden } from '@/components/ui/utils';
import { paths } from '@/config/paths';

import styles from './brand-mark.module.css';

interface BrandMarkProps {
  readonly asLink?: boolean;
  readonly short?: boolean;
}

export function BrandMark({
  asLink = false,
  short = false,
}: Readonly<BrandMarkProps>): ReactElement {
  // "DM" alone can't name the link, and hidden letters space it out (#647)
  const wordmark = (
    <>
      <Letters data-highlight="true">D</Letters>
      {short ? null : <Letters>elve</Letters>}
      <Letters data-highlight="true">M</Letters>
      {short ? null : <Letters>oar</Letters>}
      <VisuallyHidden>{asLink ? 'DelveMoar Home' : 'DelveMoar'}</VisuallyHidden>
    </>
  );

  return (
    <Box className={styles['brand-mark']}>
      {asLink ? <LinkedBrand>{wordmark}</LinkedBrand> : wordmark}
    </Box>
  );
}

function Letters({ children, ...props }: Readonly<TextProps>) {
  return (
    <Text aria-hidden="true" as="span" size="9" {...props}>
      {children}
    </Text>
  );
}

// Linked variant lives in its own component so `useLocation` only runs when
// asLink={true}. That lets the unlinked variant render outside a router
// (Storybook, isolated previews) without crashing.
function LinkedBrand({ children }: { readonly children: ReactNode }) {
  const { pathname } = useLocation();
  const isActive = pathname === paths.home.path;

  return (
    <Link
      aria-current={isActive ? 'page' : undefined}
      className={styles['brand-mark']}
      data-active={isActive ? 'true' : undefined}
      data-discover={isActive ? undefined : 'true'}
      to={paths.home.path}
    >
      {children}
    </Link>
  );
}
