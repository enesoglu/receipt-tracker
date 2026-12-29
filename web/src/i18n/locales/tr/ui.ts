import type { Translations } from '../../translations';

export const ui = {
  cancel: 'Vazgeç',
  closeDialog: 'Pencereyi kapat',
  loading: 'Yükleniyor',
  somethingWentWrong: 'Bir sorun oluştu',
  tryAgain: 'Tekrar dene',
  noItems: 'Gösterilecek kayıt yok.',
  month: 'Ay',
  previousMonth: 'Önceki ay',
  nextMonth: 'Sonraki ay',
  moneyFormat:
    'en fazla iki ondalık basamaklı bir sayı girin; ondalık için . veya , kullanabilirsiniz (örneğin 351,90)',
  quantityFormat:
    'en fazla üç ondalık basamaklı bir sayı girin; ondalık için . veya , kullanabilirsiniz (örneğin 1,250)',
  ambiguousAmount:
    'binli bir tutarsa {{digits}},00 yazın, değilse en fazla iki ondalık basamak kullanın',
  positiveQuantity:
    'sıfırdan büyük olmalı ve en fazla üç ondalık basamak içermeli',
} as const satisfies Translations['ui'];
