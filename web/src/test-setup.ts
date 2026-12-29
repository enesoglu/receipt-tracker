import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { setLanguage } from './i18n/i18n';

afterEach(() => {
  // Tests of the build tooling run without a page.
  if (typeof document === 'undefined') return;
  cleanup();
  setLanguage('en');
  localStorage.removeItem('receipt-tracker-language');
});
