import { t, type GuideMap, type PageGuide } from '../types';

const designProject: PageGuide = {
  title: t('Design projects', 'Tasarım projeleri'),
  purpose: t('Every design project with its designers, stage and files from the Design server.', 'Tüm tasarım projeleri; tasarımcıları, aşaması ve Design sunucusundaki dosyalarıyla.'),
  steps: [
    t('Filter by region, type, designer or stage; "New design" adds a project.', 'Bölgeye, türe, tasarımcıya veya aşamaya göre filtreleyin; "New design" yeni proje ekler.'),
    t('Open a project to see its overview, notes and all its files.', 'Özetini, notlarını ve tüm dosyalarını görmek için bir projeyi açın.'),
    t('Click a file to view it. Design files are view only: they cannot be downloaded.', 'Görüntülemek için dosyaya tıklayın. Tasarım dosyaları yalnızca görüntülenir, indirilemez.'),
  ],
  data: [
    t('Design projects in T-ERP; the files are read from the project\'s folder on the Design server (Dropbox).', 'T-ERP\'deki tasarım projeleri; dosyalar projenin Design sunucusundaki (Dropbox) klasöründen okunur.'),
  ],
};

const library = (en: string, tr: string, whatEn: string, whatTr: string): PageGuide => ({
  title: t(en, tr),
  purpose: t(whatEn, whatTr),
  steps: [
    t('Use the upload or add button at the top, then fill in the title, type and tags.', 'Üstteki yükleme veya ekleme düğmesini kullanın, ardından başlık, tür ve etiketleri doldurun.'),
    t('Search or filter by tag or category to find an item.', 'Bir öğeyi bulmak için arayın veya etikete ya da kategoriye göre filtreleyin.'),
  ],
  data: [t('Stored in T-ERP; files are kept in Dropbox.', 'T-ERP\'de saklanır; dosyalar Dropbox\'ta tutulur.')],
});

export const DESIGN_GUIDES: GuideMap = {
  '/design': designProject,
  '/design/[key]': designProject,
  '/design/jobs': {
    title: t('Design Jobs', 'Tasarım İşleri'),
    purpose: t('Every design request from Sales, who is working on it and when it is due.', 'Satıştan gelen tüm tasarım talepleri, üzerinde kimin çalıştığı ve ne zaman biteceği.'),
    steps: [
      t('Switch between Board, List, Calendar and Team (workload) views.', 'Board, List, Calendar ve Team (iş yükü) görünümleri arasında geçiş yapın.'),
      t('Assign a designer to unassigned jobs; set the priority and due date.', 'Atanmamış işlere tasarımcı atayın; öncelik ve bitiş tarihini belirleyin.'),
      t('Open a job to see the brief, files, materials, versions and activity; upload a new version when it is ready.', 'Brifi, dosyaları, malzemeleri, versiyonları ve hareketleri görmek için işi açın; hazır olunca yeni versiyon yükleyin.'),
    ],
    data: [t('Sales Design jobs created from CRM opportunities in T-ERP.', 'T-ERP\'de CRM fırsatlarından oluşturulan Sales Design işleri.')],
  },
  '/design/reviews': {
    title: t('Design Reviews', 'Tasarım İncelemeleri'),
    purpose: t('Review links sent to customers so they can see and comment on a design.', 'Müşterilerin bir tasarımı görüp yorum yapabilmesi için gönderilen inceleme bağlantıları.'),
    steps: [t('"Open job" goes to the design job; "Revoke" stops a link from working.', '"Open job" tasarım işine gider; "Revoke" bağlantının çalışmasını durdurur.')],
    data: [t('Review links created on design jobs in T-ERP.', 'T-ERP\'deki tasarım işlerinde oluşturulan inceleme bağlantıları.')],
  },
  '/design/folders': {
    title: t('Design folder matching', 'Tasarım klasörü eşleştirme'),
    purpose: t('Links each design project to its folder on the Design server, so its files show up.', 'Her tasarım projesini Design sunucusundaki klasörüne bağlar; böylece dosyaları görünür.'),
    steps: [
      t('Check "Projects without a folder" and "Folders without a project".', '"Projects without a folder" ve "Folders without a project" listelerine bakın.'),
      t('"Link" a folder to its project; "Unlink" a wrong match; "Archive" folders that are not projects.', 'Klasörü projesine "Link" ile bağlayın; yanlış eşleşmeyi "Unlink" ile kaldırın; proje olmayan klasörleri "Archive" edin.'),
    ],
    data: [t('The folder list of the Design server in Dropbox, matched with T-ERP projects by project number.', 'Dropbox\'taki Design sunucusunun klasör listesi, T-ERP projeleriyle proje numarasına göre eşleştirilir.')],
  },
  '/design/assets': library('Design Assets', 'Tasarım Varlıkları', 'Shared design files (images, renders, documents) the team reuses.', 'Ekibin tekrar kullandığı ortak tasarım dosyaları (görseller, render\'lar, belgeler).'),
  '/design/brands': library('Brand Kits', 'Marka Kitleri', 'Each customer brand\'s colours, fonts, guidelines and files.', 'Her müşteri markasının renkleri, yazı tipleri, kılavuzları ve dosyaları.'),
  '/design/materials': library('Materials', 'Malzemeler', 'The material library: finishes, colours and suppliers designers choose from.', 'Malzeme kütüphanesi: tasarımcıların seçtiği yüzeyler, renkler ve tedarikçiler.'),
  '/design/products': {
    title: t('Products (concept)', 'Ürünler (taslak)'),
    purpose: t('A preview of the coming Products catalogue: the item list, the new product wizard and the estimator. Nothing is saved yet.', 'Gelecek Ürünler kataloğunun önizlemesi: ürün listesi, yeni ürün sihirbazı ve estimator. Henüz hiçbir şey kaydedilmez.'),
    steps: [t('Switch between Item List, New Product and Estimator with the buttons at the top.', 'Üstteki düğmelerle Item List, New Product ve Estimator arasında geçin.')],
    data: [t('Sample cards only; no real data.', 'Yalnızca örnek kartlar; gerçek veri yok.')],
  },
  '/design/videos': {
    title: t('Product videos & stickers', 'Ürün videoları ve etiketler'),
    purpose: t('Products with their installation and production videos, and the QR stickers that link to them.', 'Montaj ve üretim videolarıyla ürünler ve bunlara bağlanan QR etiketleri.'),
    steps: [
      t('"Add product": code, name, specifications, drawing and colour.', '"Add product": kod, ad, özellikler, çizim ve renk.'),
      t('Create an upload link (no login needed) so the floor or the installers can send their videos.', 'Atölye veya montajcıların videolarını gönderebilmesi için yükleme bağlantısı oluşturun (giriş gerekmez).'),
      t('Download the sticker PDF or the QR code (PNG / SVG) to print.', 'Yazdırmak için etiket PDF\'ini veya QR kodunu (PNG / SVG) indirin.'),
    ],
    data: [t('Stored in T-ERP; the videos are kept in Dropbox.', 'T-ERP\'de saklanır; videolar Dropbox\'ta tutulur.')],
  },
};
