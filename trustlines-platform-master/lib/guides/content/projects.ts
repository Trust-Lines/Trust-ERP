import { t, type GuideMap, type PageGuide } from '../types';

const quickProject: PageGuide = {
  title: t('New project (short form)', 'Yeni proje (kısa form)'),
  purpose: t('Open a won job in a minute: it gets its project number, its row and its Dropbox folders.', 'Kazanılan bir işi bir dakikada açın: proje numarası, satırı ve Dropbox klasörleri oluşur.'),
  steps: [
    t('Pick the region and service line, then the customer name and address.', 'Bölgeyi ve hizmet hattını, ardından müşteri adını ve adresi seçin.'),
    t('Set the estimated delivery date and the PMs on both sides.', 'Tahmini teslim tarihini ve iki taraftaki PM\'leri belirleyin.'),
    t('Choose where it starts on the Dashboard. "Send to Trust" also opens it in the Trust System (needs the permission).', 'Dashboard\'da nereden başlayacağını seçin. "Send to Trust" onu Trust System\'de de açar (yetki gerekir).'),
  ],
  data: [
    t('The next project number comes from the running number set on the Sales Team page; folders are created in Dropbox.', 'Sıradaki proje numarası Sales Team sayfasındaki sayaçtan gelir; klasörler Dropbox\'ta oluşturulur.'),
  ],
};

const fullProjectForm: PageGuide = {
  title: t('Project form', 'Proje formu'),
  purpose: t('Create or edit a project with every detail, step by step.', 'Bir projeyi tüm detaylarıyla adım adım oluşturun veya düzenleyin.'),
  steps: [
    t('Paste the deal email into "Auto-fill" to fill the form for you, then check it.', 'Formu sizin yerinize doldurması için anlaşma e-postasını "Auto-fill" alanına yapıştırın, sonra kontrol edin.'),
    t('Go through the steps: project info, categories and value, timeline, Dropbox folder, integrations, team.', 'Adımları sırayla geçin: proje bilgisi, kategoriler ve değer, zaman çizelgesi, Dropbox klasörü, entegrasyonlar, ekip.'),
    t('"Browse Dropbox" picks an existing folder instead of creating a new one.', '"Browse Dropbox" yeni klasör oluşturmak yerine mevcut bir klasörü seçer.'),
  ],
  data: [t('Saved to T-ERP projects; folders are created in or linked from Dropbox.', 'T-ERP projelerine kaydedilir; klasörler Dropbox\'ta oluşturulur veya oradan bağlanır.')],
};

const projectTab = (en: string, tr: string, whatEn: string, whatTr: string, steps: PageGuide['steps'], data: PageGuide['data']): PageGuide => ({
  title: t(en, tr),
  purpose: t(whatEn, whatTr),
  steps: [...steps, t('The tabs at the top move between the project\'s pages.', 'Üstteki sekmeler projenin sayfaları arasında geçiş yapar.')],
  data,
});

export const PROJECT_GUIDES: GuideMap = {
  '/projects': {
    title: t('Supply Projects', 'Tedarik Projeleri'),
    purpose: t('The list of every project with its region, production types, stage, owner and due date.', 'Tüm projelerin listesi: bölge, üretim türleri, aşama, sorumlu ve bitiş tarihiyle.'),
    steps: [
      t('Filter: "Waiting on me", "Blocked", region, stage or owner. Choose the columns to show.', 'Filtreleyin: "Waiting on me", "Blocked", bölge, aşama veya sorumlu. Gösterilecek sütunları seçin.'),
      t('Click a project to open it.', 'Açmak için bir projeye tıklayın.'),
      t('"New project" opens the short form; "Full form" opens the step-by-step form.', '"New project" kısa formu, "Full form" adım adım formu açar.'),
    ],
    data: [t('T-ERP projects, with their stage and owner from the Dashboard.', 'T-ERP projeleri; aşama ve sorumlu bilgisi Dashboard\'dan gelir.')],
  },
  '/projects/open': quickProject,
  '/dashboard/new-project': quickProject,
  '/projects/new': fullProjectForm,
  '/projects/[id]/edit': fullProjectForm,
  '/projects/[id]': projectTab(
    'Project overview', 'Proje özeti',
    'Everything about one project: key dates, timeline, documents, Dropbox files, notes and activity.',
    'Bir projeyle ilgili her şey: önemli tarihler, zaman çizelgesi, belgeler, Dropbox dosyaları, notlar ve hareketler.',
    [
      t('Check the key dates and the timeline at the top.', 'Üstteki önemli tarihleri ve zaman çizelgesini kontrol edin.'),
      t('"Upload document": pick the document type (plan, drawings, item list, packing list…) and drop the file. Some types need approval.', '"Upload document": belge türünü (plan, çizimler, ürün listesi, çeki listesi…) seçip dosyayı bırakın. Bazı türler onay gerektirir.'),
      t('The Dropbox section shows the project folder live; "Open in Dropbox" opens it.', 'Dropbox bölümü proje klasörünü canlı gösterir; "Open in Dropbox" onu açar.'),
    ],
    [
      t('The project record in T-ERP; documents and files from the project\'s Dropbox folder.', 'T-ERP\'deki proje kaydı; belgeler ve dosyalar projenin Dropbox klasöründen.'),
    ],
  ),
  '/projects/[id]/types': projectTab(
    'Production types', 'Üretim türleri',
    'The project\'s production categories and their items, with the sales design files.',
    'Projenin üretim kategorileri ve kalemleri, satış tasarım dosyalarıyla birlikte.',
    [t('Review each type and its items; open the sales design files for reference.', 'Her türü ve kalemlerini inceleyin; referans için satış tasarım dosyalarını açın.')],
    [t('Production items from the Production Board (linked with the Trust System) and the Sales Design job.', 'Üretim kalemleri Production Board\'dan (Trust System ile bağlı) ve Sales Design işinden.')],
  ),
  '/projects/[id]/finance': projectTab(
    'Project finance', 'Proje finansı',
    'The project\'s production value, invoices, payments and expenses in one place.',
    'Projenin üretim değeri, faturaları, ödemeleri ve giderleri tek yerde.',
    [t('Read the production value against what was paid and spent.', 'Üretim değerini ödenen ve harcananla karşılaştırarak okuyun.')],
    [t('Production Board items, supplier invoices and payments, and Expenses in T-ERP.', 'Production Board kalemleri, tedarikçi faturaları ve ödemeleri ile T-ERP\'deki Giderler.')],
  ),
  '/projects/[id]/finalization': projectTab(
    'PM Finalization', 'PM Sonlandırma',
    'Before production: change requests, site readiness and the communication with the customer.',
    'Üretimden önce: değişiklik talepleri, saha hazırlığı ve müşteriyle iletişim.',
    [
      t('"Add Request" records a change and how many days it moves the timeline.', '"Add Request" bir değişikliği ve takvimi kaç gün kaydırdığını kaydeder.'),
      t('Set the target ready date for the site and keep the communication timeline up to date.', 'Saha için hedef hazır olma tarihini girin ve iletişim zaman çizelgesini güncel tutun.'),
    ],
    [t('Stored on the project in T-ERP.', 'T-ERP\'de projeye kaydedilir.')],
  ),
  '/projects/[id]/delivery': projectTab(
    'Delivery & Build', 'Teslimat ve Kurulum',
    'How the project is delivered and installed, the punch list, and the customer\'s acceptance.',
    'Projenin nasıl teslim edilip kurulacağı, eksik listesi (punch list) ve müşteri kabulü.',
    [
      t('Set the delivery method, installation date and who builds it.', 'Teslimat yöntemini, montaj tarihini ve kimin kuracağını belirleyin.'),
      t('Add punch items and tick them off as they are fixed.', 'Eksik kalemleri ekleyin ve giderildikçe işaretleyin.'),
      t('"Record Acceptance" when the customer signs off, then "Mark Delivered and Complete".', 'Müşteri onaylayınca "Record Acceptance", ardından "Mark Delivered and Complete".'),
    ],
    [t('The project in T-ERP, with shipped items from Logistics (containers).', 'T-ERP\'deki proje; sevk edilen kalemler Logistics\'ten (konteynerler).')],
  ),
  '/projects/[id]/handover': projectTab(
    'Project Handover', 'Proje Devri',
    'Hand the project from Sales to Operations: summary, checklist, handover meeting, customer contacts.',
    'Projeyi satıştan operasyona devredin: özet, kontrol listesi, devir toplantısı, müşteri kişileri.',
    [
      t('Fill in the summary and tick the checklist.', 'Özeti doldurun ve kontrol listesini işaretleyin.'),
      t('Attach the customer\'s contacts and record the handover meeting, then "Mark complete".', 'Müşteri kişilerini ekleyin ve devir toplantısını kaydedin, ardından "Mark complete".'),
    ],
    [t('Stored on the project in T-ERP.', 'T-ERP\'de projeye kaydedilir.')],
  ),
  '/projects/trash': {
    title: t('Projects Trash', 'Projeler Çöp Kutusu'),
    purpose: t('Deleted projects. They are removed for good on the auto-delete date.', 'Silinen projeler. Otomatik silme tarihinde kalıcı olarak kaldırılır.'),
    steps: [
      t('Restore what was deleted by mistake; "Delete forever" removes it now.', 'Yanlışlıkla silineni geri alın; "Delete forever" hemen kaldırır.'),
      t('A restore is blocked if an active project already uses the same code.', 'Aynı kodu kullanan aktif bir proje varsa geri alma engellenir.'),
    ],
    data: [t('Deleted projects in T-ERP.', 'T-ERP\'deki silinmiş projeler.')],
  },
  '/projects/folders': {
    title: t('Project folder matching', 'Proje klasörü eşleştirme'),
    purpose: t('Links each project to its Dropbox folder on the Supply server.', 'Her projeyi Supply sunucusundaki Dropbox klasörüne bağlar.'),
    steps: [
      t('Check "Projects without a folder" and "Folders without a project".', '"Projects without a folder" ve "Folders without a project" listelerine bakın.'),
      t('"Link" a folder to its project, "Unlink" a wrong match, "Archive" what is not a project.', 'Klasörü projesine "Link" ile bağlayın, yanlış eşleşmeyi "Unlink" ile kaldırın, proje olmayanı "Archive" edin.'),
    ],
    data: [t('The Supply server folder list in Dropbox, matched with T-ERP projects by number.', 'Dropbox\'taki Supply sunucusu klasör listesi, T-ERP projeleriyle numaraya göre eşleştirilir.')],
  },
  '/pm': {
    title: t('PM Workspace', 'PM Çalışma Alanı'),
    purpose: t('For project managers: what is waiting on you, the deadlines of the next 7 days, and the health of your projects.', 'Proje yöneticileri için: sizi bekleyenler, önümüzdeki 7 günün son tarihleri ve projelerinizin durumu.'),
    steps: [
      t('Start with "Waiting on me", ordered by urgency.', 'Aciliyete göre sıralanmış "Waiting on me" ile başlayın.'),
      t('Check "Upcoming deadlines", then the project list (blocked, on hold, on track).', '"Upcoming deadlines"a, ardından proje listesine (blocked, on hold, on track) bakın.'),
    ],
    data: [t('Projects, approvals, change requests and installations in T-ERP.', 'T-ERP\'deki projeler, onaylar, değişiklik talepleri ve montajlar.')],
  },
  '/management': {
    title: t('Management Workspace', 'Yönetim Çalışma Alanı'),
    purpose: t('The company view: what blocks projects company-wide, each PM\'s workload, and project health.', 'Şirket görünümü: projeleri şirket genelinde ne engelliyor, her PM\'in iş yükü ve projelerin durumu.'),
    steps: [
      t('"Company Blockers" shows how many projects each blocker holds up.', '"Company Blockers" her engelin kaç projeyi durdurduğunu gösterir.'),
      t('"Workload" shows projects per PM; open a project from "Project Health".', '"Workload" PM başına proje sayısını gösterir; "Project Health"ten bir projeyi açın.'),
    ],
    data: [t('Projects, approvals, change requests, deliveries and installations in T-ERP.', 'T-ERP\'deki projeler, onaylar, değişiklik talepleri, teslimatlar ve montajlar.')],
  },
};
