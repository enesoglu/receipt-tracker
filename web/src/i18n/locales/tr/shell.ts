import type { Translations } from '../../translations';

export const shell = {
  nav: {
    receipts: 'Fişler',
    review: 'Kontrol',
    products: 'Ürünler',
    spending: 'Harcamalar',
    stores: 'Mağazalar',
    categories: 'Kategoriler',
    settings: 'Ayarlar',
    upload: 'Yükle',
    more: 'Diğer',
    primary: 'Ana menü',
    mobile: 'Mobil menü',
    home: 'Fişler, ana sayfa',
    menu: 'Menü',
    close: 'Kapat',
  },
  signOut: 'Çıkış yap',
  toggleTheme: 'Temayı değiştir',
  toReview: 'Kontrol: {{count}}',
  waiting: '{{count}} bekliyor',
  thisMonth: 'bu ay {{amount}}',
  processing_one: '{{count}} fiş işleniyor',
  processing_other: '{{count}} fiş işleniyor',
  loadingWorkspace: 'Hesabınız yükleniyor...',
  checkingSession: 'Oturum kontrol ediliyor...',
  sessionFailed: 'Oturumunuz doğrulanamadı',
  notFound: {
    title: 'Sayfa bulunamadı',
    description: 'Açmak istediğiniz sayfa yok.',
    emptyTitle: 'Bu adreste bir şey yok',
    emptyDescription: 'Menüden bir bölüm seçin veya Fişler sayfasına dönün.',
    back: 'Fişlere dön',
  },
  signIn: {
    tagline: 'Harcamalarınız, fişlerinizden okunur.',
    closedTitle: 'Erişim kapalı',
    closedDescription:
      'Bu uygulamayı yalnızca davet edilen hesaplar kullanabilir. Giriş yapmadan önce uygulama sahibinden e-posta adresinizi eklemesini isteyin.',
    google: 'Google ile giriş yap',
  },
} as const satisfies Translations['shell'];
