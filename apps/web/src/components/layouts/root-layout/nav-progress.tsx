import type { ReactElement } from 'react';
import { useEffect, useRef } from 'react';
import { useNavigation } from 'react-router-dom';

import styles from './nav-progress.module.css';

const DATA_PHASE = 'phase';
const PHASES = {
  COMPLETING: 'completing',
  IDLE: 'idle',
  LOADING: 'loading',
} as const;
const TIMER_DURATION_MS = 350; // duration of the "completing" phase in ms

export function NavProgress(): ReactElement {
  const { state } = useNavigation();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    if (state === PHASES.LOADING) {
      element.dataset[DATA_PHASE] = PHASES.LOADING;
      return;
    }

    if (element.dataset[DATA_PHASE] === PHASES.LOADING) {
      element.dataset[DATA_PHASE] = PHASES.COMPLETING;
      const timer = setTimeout(() => {
        element.dataset[DATA_PHASE] = PHASES.IDLE;
      }, TIMER_DURATION_MS);
      return () => {
        clearTimeout(timer);
      };
    }
    // else no-op
    return;
  }, [state]);

  return (
    <div
      aria-hidden="true"
      className={styles['nav-progress']}
      data-phase="idle"
      ref={containerRef}
    >
      <div className={styles['bar']} />
    </div>
  );
}
