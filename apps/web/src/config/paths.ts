export const paths = {
  account: {
    displayName: 'Account',
    getHref: (): string => '/account',
    path: '/account',
  },
  accountBookDetail: {
    displayName: 'Book',
    getHref: (bookId: string): string => `/account/books/${bookId}`,
    path: '/account/books/:bookId',
  },
  accountBooks: {
    displayName: 'My Books',
    getHref: (): string => '/account/books',
    path: '/account/books',
  },
  accountCampaignDetail: {
    displayName: 'Campaign',
    getHref: (campaignId: string): string => `/account/campaigns/${campaignId}`,
    path: '/account/campaigns/:campaignId',
  },
  accountCampaigns: {
    displayName: 'Campaigns',
    getHref: (): string => '/account/campaigns',
    path: '/account/campaigns',
  },
  // Target of the email-change confirmation link; reads the token from ?token=.
  confirmEmailChange: {
    displayName: 'Confirm email change',
    getHref: (): string => '/confirm-email-change',
    path: '/confirm-email-change',
  },
  forgotPassword: {
    displayName: 'Forgot password',
    getHref: (): string => '/forgot-password',
    path: '/forgot-password',
  },
  home: {
    displayName: 'Home',
    getHref: (): string => '/',
    path: '/',
  },
  itemDetail: {
    displayName: 'Item Detail',
    getHref: (slug: string): string => `/items/${slug}`,
    path: '/items/:slug',
  },
  items: {
    displayName: 'Items',
    getHref: (): string => '/items',
    path: '/items',
  },
  login: {
    displayName: 'Log in',
    getHref: (): string => '/login',
    path: '/login',
  },
  monsterDetail: {
    displayName: 'Monster Detail',
    getHref: (slug: string): string => `/monsters/${slug}`,
    path: '/monsters/:slug',
  },
  monsters: {
    displayName: 'Monsters',
    getHref: (): string => '/monsters',
    path: '/monsters',
  },
  // Target of the password-reset email link; reads the token from ?token=.
  resetPassword: {
    displayName: 'Reset password',
    getHref: (): string => '/reset-password',
    path: '/reset-password',
  },
  signup: {
    displayName: 'Sign up',
    getHref: (): string => '/signup',
    path: '/signup',
  },
  spellDetail: {
    displayName: 'Spell Detail',
    getHref: (slug: string): string => `/spells/${slug}`,
    path: '/spells/:slug',
  },
  spells: {
    displayName: 'Spells',
    getHref: (): string => '/spells',
    path: '/spells',
  },
  // Target of the verification email link; reads the token from ?token=.
  verifyEmail: {
    displayName: 'Verify email',
    getHref: (): string => '/verify-email',
    path: '/verify-email',
  },
};
