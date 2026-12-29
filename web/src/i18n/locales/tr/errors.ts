import type { Translations } from '../../translations';

export const errors = {
  connection: 'Bağlantı hatası',
  unreachable: 'Sunucuya ulaşılamadı.',
  generic: 'Hata',
  requestFailed: 'İstek başarısız oldu',
  tryAgain: 'Bir sorun oluştu. Lütfen tekrar deneyin.',
} as const satisfies Translations['errors'];
