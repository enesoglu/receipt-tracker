/** The primary destinations remain visible in the desktop header. */
export const primaryNavItems = [
  { to: '/receipts', label: 'shell.nav.receipts' },
  { to: '/review', label: 'shell.nav.review' },
  { to: '/products', label: 'shell.nav.products' },
  { to: '/spending', label: 'shell.nav.spending' },
] as const;

/** Secondary destinations appear under More on desktop. */
export const secondaryNavItems = [
  { to: '/stores', label: 'shell.nav.stores' },
  { to: '/categories', label: 'shell.nav.categories' },
  { to: '/settings', label: 'shell.nav.settings' },
] as const;
