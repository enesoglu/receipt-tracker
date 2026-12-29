import type { en } from './locales/en';

type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/**
 * The shape of a language that is translated from English. Keys may be
 * missing, since English fills in for them, but unknown ones are type
 * errors. A plural takes the categories its own language needs.
 */
type Translated<T> = {
  readonly [
    K in keyof T as K extends `${infer Base}_other`
      ? `${Base}_${PluralCategory}`
      : K
  ]?: T[K] extends string ? string : Translated<T[K]>;
};

export type Translations = Translated<typeof en>;
