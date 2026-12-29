import type { Translations } from '../../translations';
import { errors } from './errors';
import { shell } from './shell';
import { ui } from './ui';

export const tr = { errors, shell, ui } as const satisfies Translations;
