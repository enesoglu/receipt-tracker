import { errors } from './errors';
import { ui } from './ui';

/** The source texts. Every other language is translated from these keys. */
export const en = { errors, ui } as const;
