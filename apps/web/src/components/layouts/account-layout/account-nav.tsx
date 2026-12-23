import { BooksIcon, UserIcon, UsersThreeIcon } from '@phosphor-icons/react';
import type { ReactElement } from 'react';
import { NavLink } from 'react-router-dom';

import { Flex } from '@/components/ui/layout';
import { paths } from '@/config/paths';
import { classNames } from '@/utils/style/class-names';

import { PendingInvitesBadge, useNavCounts } from '../nav-counts';

import styles from './account-nav.module.css';

export function AccountNav(): ReactElement {
  const { pendingInvites } = useNavCounts();

  return (
    <Flex asChild direction={{ initial: 'row', md: 'column' }} gap="1">
      <nav aria-label="Account">
        <NavLink className={linkClass} end to={paths.account.getHref()}>
          <UserIcon aria-hidden="true" /> Account
        </NavLink>
        <NavLink className={linkClass} to={paths.accountBooks.getHref()}>
          <BooksIcon aria-hidden="true" /> My books
        </NavLink>
        <NavLink className={linkClass} to={paths.accountCampaigns.getHref()}>
          <UsersThreeIcon aria-hidden="true" /> Campaigns{' '}
          <PendingInvitesBadge count={pendingInvites} />
        </NavLink>
      </nav>
    </Flex>
  );
}

function linkClass({ isActive }: { isActive: boolean }) {
  return classNames(styles['link'], isActive ? styles['active'] : undefined);
}
