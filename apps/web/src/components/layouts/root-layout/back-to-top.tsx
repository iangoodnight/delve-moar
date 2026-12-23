import {
  usePrefersReducedMotion,
  useWindowScroll,
  useWindowSize,
} from '@goodnight-dev/react-hooks';
import { ArrowUpIcon } from '@phosphor-icons/react';
import type { ReactElement } from 'react';

import { IconButton } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';

import styles from './back-to-top.module.css';

// how many screens down the page the reader must be before it shows
const SCREENS_DOWN = 2;
const LABEL = 'Back to top';

interface BackToTopProps {
  // takes focus after the jump, so keyboard and screen reader users land at
  // the top too
  readonly focusTargetId: string;
}

export function BackToTop({
  focusTargetId,
}: Readonly<BackToTopProps>): ReactElement | null {
  const { y } = useWindowScroll();
  const { height } = useWindowSize();
  const prefersReducedMotion = usePrefersReducedMotion();

  if (y === undefined || height === undefined || y < height * SCREENS_DOWN) {
    return null;
  }

  const handleClick = () => {
    window.scrollTo({
      // undefined means not known yet, so it counts as reduced
      behavior: prefersReducedMotion === false ? 'smooth' : 'auto',
      top: 0,
    });
    document
      .querySelector<HTMLElement>(`#${CSS.escape(focusTargetId)}`)
      ?.focus({ preventScroll: true });
  };

  return (
    <Tooltip content={LABEL}>
      <IconButton
        aria-label={LABEL}
        className={styles['back-to-top']}
        onClick={handleClick}
        radius="full"
        size="4"
      >
        <ArrowUpIcon aria-hidden="true" weight="bold" />
      </IconButton>
    </Tooltip>
  );
}
