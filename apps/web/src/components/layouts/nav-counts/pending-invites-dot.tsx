import styles from './pending-invites-dot.module.css';

interface PendingInvitesDotProps {
  readonly count: number;
}

// a mark on a menu's trigger for invites inside it; the trigger's own label
// carries the words
export function PendingInvitesDot({ count }: Readonly<PendingInvitesDotProps>) {
  if (count === 0) {
    return null;
  }
  return <span aria-hidden="true" className={styles['dot']} />;
}
