import type { Translations } from '../../translations';

export const categories = {
  title: 'Kategoriler',
  description:
    'Harcamaları gruplar. Bir ürünün en fazla bir kategorisi olabilir.',
  nameRequired: 'Kategori adı gerekli.',
  nameTooLong: 'Kategori adı en fazla 100 karakter olabilir.',
  created: 'Kategori oluşturuldu: “{{name}}”.',
  renamed: 'Kategorinin yeni adı: “{{name}}”.',
  deleted: 'Kategori silindi: “{{name}}”.',
  createFailed: 'Kategori oluşturulamadı',
  name: 'Kategori adı',
  namePlaceholder: 'Yeni kategori, örneğin Evcil hayvan',
  nameHint:
    'Kategori adları benzersizdir (büyük/küçük harf fark etmez) ve en fazla 100 karakter olabilir.',
  add: 'Ekle',
  loading: 'Kategoriler yükleniyor…',
  failed: 'Kategoriler yüklenemedi',
  emptyTitle: 'Henüz kategori yok',
  emptyDescription:
    'Ürünleri düzenlemek için yukarıdan ilk kategoriyi ekleyin.',
  list: 'Kategori listesi',
  renameLabel: 'Adını değiştir: {{name}}',
  newName: 'Yeni ad',
  renameFailed: 'Kategori yeniden adlandırılamadı',
  deleteLabel: 'Sil: {{name}}',
  deleteTitle: '“{{name}}” silinsin mi?',
  delete: 'Kategoriyi sil',
  deleteFailed: 'Kategori silinemedi',
  inUse_one: 'Bu kategoriyi {{count}} ürün kullanıyor',
  inUse_other: 'Bu kategoriyi {{count}} ürün kullanıyor',
  inUseWarning_one:
    '“{{name}}” silinince hiçbir ürün silinmez; {{count}} ürün kategorisiz kalır.',
  inUseWarning_other:
    '“{{name}}” silinince hiçbir ürün silinmez; {{count}} ürün kategorisiz kalır.',
  unusedWarning:
    '“{{name}}” kategorisini kullanan ürün yok. Silme işlemi geri alınamaz.',
} as const satisfies Translations['categories'];
