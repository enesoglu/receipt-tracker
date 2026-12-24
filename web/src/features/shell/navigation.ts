/** The primary destinations remain visible in the desktop header. */
export const primaryNavItems = [
  { to: '/receipts', label: 'Receipts' },
  { to: '/review', label: 'Review' },
  { to: '/products', label: 'Products' },
  { to: '/spending', label: 'Spending' },
] as const;

/** Secondary destinations appear under More on desktop. */
export const secondaryNavItems = [
  { to: '/stores', label: 'Stores' },
  { to: '/categories', label: 'Categories' },
  { to: '/settings', label: 'Settings' },
] as const;
