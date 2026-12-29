/** Texts of the page frame, the session checks and the sign-in screen. */
export const shell = {
  /** The browser tab; index.html shows the same until the page starts. */
  documentTitle: 'Receipt tracker',
  nav: {
    receipts: 'Receipts',
    review: 'Review',
    products: 'Products',
    spending: 'Spending',
    stores: 'Stores',
    categories: 'Categories',
    settings: 'Settings',
    upload: 'Upload',
    more: 'More',
    primary: 'Primary',
    mobile: 'Mobile',
    home: 'Receipt home',
    menu: 'Menu',
    close: 'Close',
  },
  signOut: 'Sign out',
  toggleTheme: 'Toggle theme',
  toReview: '{{count}} to review',
  waiting: '{{count}} waiting',
  thisMonth: '{{amount}} this month',
  processing_one: 'Processing {{count}} receipt',
  processing_other: 'Processing {{count}} receipts',
  loadingWorkspace: 'Loading your workspace...',
  checkingSession: 'Checking session...',
  sessionFailed: 'Could not verify your session',
  notFound: {
    title: 'Page not found',
    description: 'The screen you requested does not exist.',
    emptyTitle: 'Nothing matches this address',
    emptyDescription:
      'Choose a section from the navigation menu or return to Receipts.',
    back: 'Back to Receipts',
  },
  signIn: {
    tagline: 'Your spending, read from your receipts.',
    closedTitle: 'Access is closed',
    closedDescription:
      'This instance is limited to invited accounts. Ask the owner to add your email before signing in.',
    google: 'Sign in with Google',
  },
} as const;
