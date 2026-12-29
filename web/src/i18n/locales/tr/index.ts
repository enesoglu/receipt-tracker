import type { Translations } from '../../translations';
import { categories } from './categories';
import { common } from './common';
import { errors } from './errors';
import { products } from './products';
import { receipts } from './receipts';
import { review } from './review';
import { scanner } from './scanner';
import { settings } from './settings';
import { shell } from './shell';
import { spending } from './spending';
import { stores } from './stores';
import { ui } from './ui';
import { upload } from './upload';

export const tr = {
  categories,
  common,
  errors,
  products,
  receipts,
  review,
  scanner,
  settings,
  shell,
  spending,
  stores,
  ui,
  upload,
} as const satisfies Translations;
