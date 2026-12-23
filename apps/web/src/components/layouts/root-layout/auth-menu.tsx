import { useHoverPrefetch } from '@goodnight-dev/react-hooks';
import {
  BooksIcon,
  SignInIcon,
  SignOutIcon,
  SwordIcon,
  UserCircleIcon,
  UserIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import type { ReactElement } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { IconButton } from '@/components/ui/button';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { paths } from '@/config/paths';
import { useAuth, useLogout } from '@/lib/auth';
import { usePathPrefetch } from '@/lib/prefetch';

import {
  PendingInvitesBadge,
  PendingInvitesDot,
  pendingInvitesText,
  useNavCounts,
} from '../nav-counts';

import styles from './auth-menu.module.css';

export function AuthMenu(): ReactElement {
  const navigate = useNavigate();
  const { status, user } = useAuth();
  const logout = useLogout();
  const { pendingInvites } = useNavCounts();
  const isAuthenticated = status === 'authenticated' && user !== null;
  const booksHover = useHoverPrefetch(usePathPrefetch(paths.accountBooks.path));
  const campaignsHover = useHoverPrefetch(
    usePathPrefetch(paths.accountCampaigns.path),
  );
  const invitesNote =
    pendingInvites > 0 ? `, ${pendingInvitesText(pendingInvites)}` : '';

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <IconButton
          aria-label={
            isAuthenticated
              ? `Account menu, signed in as ${user.username}${invitesNote}`
              : 'Account menu'
          }
          className={styles['trigger']}
          radius="full"
          size="3"
          variant="soft"
          {...(isAuthenticated ? {} : { color: 'gray' as const })}
        >
          <UserCircleIcon
            size={26}
            weight={isAuthenticated ? 'fill' : 'regular'}
          />
          {isAuthenticated && <PendingInvitesDot count={pendingInvites} />}
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" variant="soft">
        {isAuthenticated ? (
          <>
            <DropdownMenu.Label>{user.username}</DropdownMenu.Label>
            <DropdownMenu.Item asChild>
              <Link to={paths.account.getHref()}>
                <UserIcon aria-hidden="true" /> Account
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item asChild>
              <Link to={paths.accountBooks.getHref()} {...booksHover}>
                <BooksIcon aria-hidden="true" /> My books
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item asChild>
              <Link to={paths.accountCampaigns.getHref()} {...campaignsHover}>
                <UsersThreeIcon aria-hidden="true" /> Campaigns{' '}
                <PendingInvitesBadge count={pendingInvites} />
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            <DropdownMenu.Item
              color="red"
              onSelect={() => {
                logout.mutate(undefined, {
                  onSuccess: () => {
                    navigate(paths.home.getHref());
                  },
                });
              }}
            >
              <SignOutIcon aria-hidden="true" /> Log out
            </DropdownMenu.Item>
          </>
        ) : (
          <>
            <DropdownMenu.Item asChild>
              <Link to={paths.login.getHref()}>
                <SignInIcon aria-hidden="true" /> Log in
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item asChild>
              <Link to={paths.signup.getHref()}>
                <SwordIcon aria-hidden="true" /> Sign up
              </Link>
            </DropdownMenu.Item>
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
