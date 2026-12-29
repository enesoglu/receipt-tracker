import { common } from './common';
import { errors } from './errors';
import { products } from './products';
import { shell } from './shell';
import { spending } from './spending';
import { ui } from './ui';

/** The source texts. Every other language is translated from these keys. */
export const en = { common, errors, products, shell, spending, ui } as const;
