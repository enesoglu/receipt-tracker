import type { Translations } from '../../translations';

export const errors = {
  connection: 'Bağlantı hatası',
  generic: 'Hata',
  tryAgain: 'Bir sorun oluştu. Lütfen tekrar deneyin.',
} as const satisfies Translations['errors'];
