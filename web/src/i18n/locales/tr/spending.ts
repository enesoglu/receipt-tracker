import type { Translations } from '../../translations';

export const spending = {
  title: 'Harcamalar',
  monthly: 'Aylık harcama ({{currency}})',
  receiptsIn_one: '{{month}} ayında {{count}} fiş',
  receiptsIn_other: '{{month}} ayında {{count}} fiş',
  chartPeriod: 'Grafik dönemi',
  sixMonths: '6 ay',
  year: 'Yıl',
  monthlyTotals: 'Aylık toplamlar ({{currency}})',
  receipts: 'Fiş sayısı',
  totalsAndCounts: 'Aylık toplamlar ve fiş sayıları',
  excluded_one:
    'Tarihi veya toplamı olmayan {{count}} fiş hiçbir aya dahil edilmedi.',
  excluded_other:
    'Tarihi veya toplamı olmayan {{count}} fiş hiçbir aya dahil edilmedi.',
  loading: 'Aylık harcamalar yükleniyor…',
  failed: 'Harcama raporu yüklenemedi',
  emptyTitle: 'Bu aralıkta harcama yok',
  emptyDescription:
    'Toplamı ve tarihi olan fişler burada para birimine göre gruplanır.',
  range: {
    title: 'Tarih aralığı',
    from: 'Başlangıç ayı',
    to: 'Bitiş ayı',
    reset: 'Son 12 aya dön',
    invalid: 'Geçersiz ay aralığı',
    format: 'Geçerli bir başlangıç ve bitiş ayı seçin (YYYY-AA).',
    order: 'Başlangıç ayı bitiş ayından sonra olamaz.',
    tooLong: 'Tarih aralığı 60 ayı geçemez.',
  },
  breakdown: {
    title: '{{month}} dağılımı',
    grouping: 'Dağılım türü',
    byCategory: 'Kategoriye göre',
    byStore: 'Mağazaya göre',
    category: 'Kategori dağılımı ({{currency}})',
    store: 'Mağaza dağılımı ({{currency}})',
    total: '{{currency}} toplamı: <amount/>',
    viewReceipts: 'Fişleri göster: {{details}}',
    loading: 'Ay dağılımı yükleniyor…',
    failed: 'Ay dağılımı yüklenemedi',
    emptyTitle: '{{month}} için kayıtlı harcama yok',
    emptyDescription: 'Bu ayda toplamı olan bir fiş bulunamadı.',
    inspect: '{{month}} fişlerine bak',
  },
} as const satisfies Translations['spending'];
