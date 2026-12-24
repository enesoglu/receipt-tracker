import { Dialog, type DialogProps } from './Dialog';

/** Bottom-aligned modal on a phone, centered on wider screens. */
export function PhoneSheet(props: Omit<DialogProps, 'variant'>) {
  return <Dialog {...props} variant="sheet" />;
}
