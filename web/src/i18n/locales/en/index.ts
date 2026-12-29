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

/** The source texts. Every other language is translated from these keys. */
export const en = {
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
} as const;
