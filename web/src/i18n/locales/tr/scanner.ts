import type { Translations } from '../../translations';

export const scanner = {
  title: 'Fiş tara',
  opening: 'Tarayıcı açılıyor',
  loadingEngine: 'Tarama motoru yükleniyor…',
  cameraTitle: 'Kamera kullanılamıyor',
  cameraDescription:
    'Kamera açılamadı. Tarayıcınızın kamera iznini kontrol edin veya fotoğrafı taramadan yükleyin.',
  engineTitle: 'Tarama motoru kullanılamıyor',
  engineDescription:
    'Tarama motoru yüklenemedi. Bunun yerine fotoğrafı taramadan yükleyin.',
  aim: 'Fişi düz tutun ve kareyi doldurun. Çizgi, algılanan kâğıdı gösterir.',
  captureFailed: 'Çekim başarısız',
  captureFailedDescription: 'Fotoğraf çekilemedi. Tekrar deneyin.',
  capture: 'Çek',
  handles: 'Köşe tutamaçlı fotoğraf',
  corners: {
    topLeft: 'Sol üst köşe',
    topRight: 'Sağ üst köşe',
    bottomRight: 'Sağ alt köşe',
    bottomLeft: 'Sol alt köşe',
  },
  drag: 'Tutamaçları fişin köşelerine sürükleyin.',
  scanFailed: 'Tarama başarısız',
  scanFailedDescription:
    'Tarama oluşturulamadı. Köşeleri düzeltip tekrar deneyin.',
  autoCorners: 'Köşeleri bul',
  wholePhoto: 'Tüm fotoğrafı kullan',
  retake: 'Yeniden çek',
  confirm: 'Onayla',
  check: 'Yüklemeden önce taramayı kontrol edin',
  blurry: 'Tarama bulanık olabilir.',
  dark: 'Tarama çok karanlık olabilir.',
  uploadAnyway: 'Yine de yükle',
} as const satisfies Translations['scanner'];
