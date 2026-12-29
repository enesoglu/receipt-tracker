import type { Translations } from '../../translations';
import { common } from './common';
import { errors } from './errors';
import { products } from './products';
import { receipts } from './receipts';
import { review } from './review';
import { shell } from './shell';
import { spending } from './spending';
import { ui } from './ui';

export const tr = {
  common,
  errors,
  products,
  receipts,
  review,
  shell,
  spending,
  ui,
} as const satisfies Translations;
