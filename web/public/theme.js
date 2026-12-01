// Restore the saved appearance before the application renders.
try {
  const theme = localStorage.getItem('receipt-tracker-theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // When storage is unavailable, the stylesheet follows the system setting.
}
