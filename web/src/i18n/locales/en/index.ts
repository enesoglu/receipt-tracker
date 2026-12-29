import { errors } from './errors';
import { shell } from './shell';
import { ui } from './ui';

/** The source texts. Every other language is translated from these keys. */
export const en = { errors, shell, ui } as const;
