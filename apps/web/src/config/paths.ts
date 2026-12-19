export const paths = {
  account: {
    displayName: 'Account',
    getHref: () => '/account',
    path: '/account',
  },
  accountBookDetail: {
    displayName: 'Book',
    getHref: (bookId: string) => `/account/books/${bookId}`,
    path: '/account/books/:bookId',
  },
  accountBooks: {
    displayName: 'My Books',
    getHref: () => '/account/books',
    path: '/account/books',
  },
  accountCampaignDetail: {
    displayName: 'Campaign',
    getHref: (campaignId: string) => `/account/campaigns/${campaignId}`,
    path: '/account/campaigns/:campaignId',
  },
  accountCampaigns: {
    displayName: 'Campaigns',
    getHref: () => '/account/campaigns',
    path: '/account/campaigns',
  },
  // Target of the email-change confirmation link; reads the token from ?token=.
  confirmEmailChange: {
    displayName: 'Confirm email change',
    getHref: () => '/confirm-email-change',
    path: '/confirm-email-change',
  },
  forgotPassword: {
    displayName: 'Forgot password',
    getHref: () => '/forgot-password',
    path: '/forgot-password',
  },
  home: {
    displayName: 'Home',
    getHref: () => '/',
    path: '/',
  },
  itemDetail: {
    displayName: 'Item Detail',
    getHref: (slug: string) => `/items/${slug}`,
    path: '/items/:slug',
  },
  items: {
    displayName: 'Items',
    getHref: () => '/items',
    path: '/items',
  },
  login: {
    displayName: 'Log in',
    getHref: () => '/login',
    path: '/login',
  },
  monsterDetail: {
    displayName: 'Monster Detail',
    getHref: (slug: string) => `/monsters/${slug}`,
    path: '/monsters/:slug',
  },
  monsters: {
    displayName: 'Monsters',
    getHref: () => '/monsters',
    path: '/monsters',
  },
  // Target of the password-reset email link; reads the token from ?token=.
  resetPassword: {
    displayName: 'Reset password',
    getHref: () => '/reset-password',
    path: '/reset-password',
  },
  signup: {
    displayName: 'Sign up',
    getHref: () => '/signup',
    path: '/signup',
  },
  spellDetail: {
    displayName: 'Spell Detail',
    getHref: (slug: string) => `/spells/${slug}`,
    path: '/spells/:slug',
  },
  spells: {
    displayName: 'Spells',
    getHref: () => '/spells',
    path: '/spells',
  },
  // Target of the verification email link; reads the token from ?token=.
  verifyEmail: {
    displayName: 'Verify email',
    getHref: () => '/verify-email',
    path: '/verify-email',
  },
};
