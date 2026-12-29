import type { Translations } from '../../translations';
import { categories } from './categories';
import { common } from './common';
import { errors } from './errors';
import { products } from './products';
import { receipts } from './receipts';
import { review } from './review';
import { shell } from './shell';
import { spending } from './spending';
import { stores } from './stores';
import { ui } from './ui';

export const tr = {
  categories,
  common,
  errors,
  products,
  receipts,
  review,
  shell,
  spending,
  stores,
  ui,
} as const satisfies Translations;
