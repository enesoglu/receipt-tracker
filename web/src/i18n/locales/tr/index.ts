import type { Translations } from '../../translations';
import { errors } from './errors';
import { ui } from './ui';

export const tr = { errors, ui } as const satisfies Translations;
