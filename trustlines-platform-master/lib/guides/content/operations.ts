import { t, type GuideMap } from '../types';

// Production, payments, stock, QC, logistics, suppliers, expenses, installation, customers.
export const OPERATIONS_GUIDES: GuideMap = {
  '/production': {
    title: t('Production Board', 'Production Board'),
    purpose: t('Every production item of every project: what is ordered, from which vendor, its PF and its status, grouped by project.', 'Tüm projelerin tüm üretim kalemleri: ne sipariş edildi, hangi tedarikçiden, PF\'i ve durumu; projeye göre gruplu.'),
    steps: [
      t('Pick the year and half at the top, or "Add Project" to show a specific project.', 'Üstten yılı ve yarıyılı seçin veya belirli bir projeyi göstermek için "Add Project".'),
      t('Open "Filters" for the ready-made lists: To Order, PO / PF waiting, Books in Progress, Receive Follow Up.', 'Hazır listeler için "Filters"ı açın: To Order, PO / PF waiting, Books in Progress, Receive Follow Up.'),
      t('Click a cell to edit it (status, vendor, dates, PF code). Changes save at once.', 'Düzenlemek için bir hücreye tıklayın (durum, tedarikçi, tarihler, PF kodu). Değişiklikler hemen kaydedilir.'),
      t('Use "Groups" to bundle PFs and follow them together.', 'PF\'leri bir araya toplayıp birlikte takip etmek için "Groups"u kullanın.'),
    ],
    data: [
      t('Linked both ways with the Trust System: a change made here goes to Trust, and a change in Trust shows here within seconds.', 'Trust System ile çift yönlü bağlıdır: burada yapılan değişiklik Trust\'a gider, Trust\'taki değişiklik birkaç saniyede burada görünür.'),
    ],
    tips: [t('Money columns appear only with the right permission (Roles page).', 'Tutar sütunları yalnızca ilgili yetkiyle görünür (Roles sayfası).')],
  },
  '/payments': {
    title: t('Payments', 'Ödemeler'),
    purpose: t('The Production Board seen from finance: what each PF costs and how much of it is paid.', 'Production Board\'un finans görünümü: her PF\'in tutarı ve ne kadarının ödendiği.'),
    steps: [
      t('Filter by paid status: Not paid, Partially paid, Fully paid.', 'Ödeme durumuna göre filtreleyin: Not paid, Partially paid, Fully paid.'),
      t('Click the payment cell of a row to record a payment.', 'Ödeme kaydetmek için satırın ödeme hücresine tıklayın.'),
    ],
    data: [t('The same rows as the Production Board, linked with the Trust System.', 'Production Board ile aynı satırlar; Trust System ile bağlı.')],
  },
  '/production/reports': {
    title: t('Production Reports', 'Üretim Raporları'),
    purpose: t('Printable reports of the Production Board: by project, supplier, group or status, including Missing & Extra and Direct Orders.', 'Production Board\'un yazdırılabilir raporları: projeye, tedarikçiye, gruba veya duruma göre; Missing & Extra ve Direct Order dahil.'),
    steps: [
      t('Pick the report and filters (status, paid / unpaid, supplier).', 'Raporu ve filtreleri seçin (durum, ödenmiş / ödenmemiş, tedarikçi).'),
      t('Choose portrait or landscape and "Print". "Refresh" reloads the data.', 'Dikey veya yatay seçip "Print"e basın. "Refresh" veriyi yeniler.'),
    ],
    data: [t('Every Production Board row you may see (linked with the Trust System).', 'Görmeye yetkili olduğunuz tüm Production Board satırları (Trust System ile bağlı).')],
  },
  '/trust-stock': {
    title: t('Trust Stock', 'Trust Stock'),
    purpose: t('Stock bought ahead of projects: what was ordered and received, what projects used, and what to re-order.', 'Projelerden önce alınan stok: ne sipariş edildi ve geldi, projeler ne kullandı, neyin yeniden sipariş edilmesi gerekiyor.'),
    steps: [
      t('The board lists each stock order (PF) and its items, like the Production Board.', 'Pano, her stok siparişini (PF) ve kalemlerini Production Board gibi listeler.'),
      t('"Stock Overview" shows quantities per item: ordered, received, on hand, used, reserved, available, with a status (Healthy, Watch, Reorder Now, Out of Stock).', '"Stock Overview" kalem başına miktarları gösterir: sipariş, gelen, eldeki, kullanılan, rezerve, kullanılabilir; durumuyla (Healthy, Watch, Reorder Now, Out of Stock).'),
      t('Use the "Re-Order list" filter to see what must be ordered again.', 'Yeniden sipariş edilmesi gerekenleri görmek için "Re-Order list" filtresini kullanın.'),
      t('"View PDF" opens the stock PF (view only). "Upload PF PDF" reads a new PF into the stock; "New Stock" adds one by hand.', '"View PDF" stok PF\'ini açar (yalnızca görüntüleme). "Upload PF PDF" yeni bir PF\'i stoka okur; "New Stock" elle ekler.'),
    ],
    data: [
      t('Stock orders and items in T-ERP, first imported from the Trust System. PF PDFs are read from the STOCK folder in Dropbox.', 'T-ERP\'deki stok siparişleri ve kalemleri; ilk olarak Trust System\'den aktarıldı. PF PDF\'leri Dropbox\'taki STOCK klasöründen okunur.'),
    ],
    tips: [t('Prices, editing and deleting each need their own switch on the Roles page.', 'Fiyatlar, düzenleme ve silme için Roles sayfasında ayrı ayrı yetki gerekir.')],
  },
  '/qc': {
    title: t('Quality Control', 'Kalite Kontrol'),
    purpose: t('Inspect production items before they ship: pass, fail, rework and re-inspect.', 'Üretim kalemlerini sevkiyattan önce kontrol edin: geçti, kaldı, yeniden işleme ve tekrar kontrol.'),
    steps: [
      t('"Ready for QC" lists the items waiting; "Start inspection" opens the checklist.', '"Ready for QC" bekleyen kalemleri listeler; "Start inspection" kontrol listesini açar.'),
      t('Mark each check Pass or Fail. Failed items go to Rework and come back for "Re-inspect".', 'Her kontrolü Pass veya Fail olarak işaretleyin. Kalan kalemler Rework\'e gider ve "Re-inspect" için geri gelir.'),
    ],
    data: [t('Production items from the Production Board; the checklists are stored in T-ERP.', 'Üretim kalemleri Production Board\'dan; kontrol listeleri T-ERP\'de saklanır.')],
  },
  '/logistics': {
    title: t('Logistics & Containers', 'Lojistik ve Konteynerler'),
    purpose: t('Every container: its route, ETA, status and the production items loaded in it.', 'Tüm konteynerler: rotası, tahmini varış tarihi, durumu ve içine yüklenen üretim kalemleri.'),
    steps: [
      t('"New Container": carrier, vessel, origin and destination ports.', '"New Container": taşıyıcı, gemi, çıkış ve varış limanları.'),
      t('Open a container to load items, attach shipping documents and track it.', 'Kalem yüklemek, sevkiyat belgelerini eklemek ve takip etmek için bir konteyneri açın.'),
    ],
    data: [t('Containers in T-ERP; the items to load come from the Production Board.', 'T-ERP\'deki konteynerler; yüklenecek kalemler Production Board\'dan gelir.')],
  },
  '/logistics/[id]': {
    title: t('Container', 'Konteyner'),
    purpose: t('One container: shipment details, documents and loaded items.', 'Tek bir konteyner: sevkiyat detayları, belgeler ve yüklenen kalemler.'),
    steps: [
      t('"Load Item" adds production items, with packages, pallets and CBM.', '"Load Item" üretim kalemlerini paket, palet ve CBM bilgisiyle ekler.'),
      t('Choose whether each item goes to the warehouse or directly to the job site.', 'Her kalemin depoya mı yoksa doğrudan şantiyeye mi gideceğini seçin.'),
      t('"Attach" adds documents; "Track" follows the container.', '"Attach" belge ekler; "Track" konteyneri takip eder.'),
    ],
    data: [t('The container in T-ERP; items from the Production Board.', 'T-ERP\'deki konteyner; kalemler Production Board\'dan.')],
  },
  '/suppliers': {
    title: t('Suppliers & Vendors', 'Tedarikçiler'),
    purpose: t('Every supplier and the balance the company owes them.', 'Tüm tedarikçiler ve şirketin onlara olan borç bakiyesi.'),
    steps: [
      t('"Update from Trust" brings in the vendors of the Trust System\'s Production board.', '"Update from Trust" Trust System Production panosundaki tedarikçileri getirir.'),
      t('"New Supplier" adds one by hand. Open a supplier to see its invoices and payments.', '"New Supplier" elle ekler. Faturalarını ve ödemelerini görmek için tedarikçiyi açın.'),
    ],
    data: [t('Suppliers in T-ERP, kept in step with the Trust System vendors.', 'T-ERP\'deki tedarikçiler; Trust System tedarikçileriyle eşit tutulur.')],
  },
  '/suppliers/[id]': {
    title: t('Supplier', 'Tedarikçi'),
    purpose: t('One supplier\'s details, invoices and payments.', 'Bir tedarikçinin bilgileri, faturaları ve ödemeleri.'),
    steps: [
      t('"Add Invoice" records an invoice; "Add payment" records a payment, against an invoice or on account.', '"Add Invoice" fatura kaydeder; "Add payment" faturaya karşı veya hesaba ödeme kaydeder.'),
      t('"Edit" changes the address and notes.', '"Edit" adresi ve notları değiştirir.'),
    ],
    data: [t('Invoices and payments in T-ERP, plus the amounts from the Trust System Production board.', 'T-ERP\'deki faturalar ve ödemeler ile Trust System Production panosundaki tutarlar.')],
  },
  '/supplier-total': {
    title: t('Supplier Total', 'Supplier Total'),
    purpose: t('What the company owes each supplier: production price, paid, due now and due later, in USD and TL. Read only.', 'Şirketin her tedarikçiye borcu: üretim tutarı, ödenen, şimdi ödenecek ve ileride ödenecek; USD ve TL olarak. Yalnızca okunur.'),
    steps: [
      t('The strip at the top shows the grand totals. Each table row is a supplier; click it to see Projects, Direct Order, Missing & Extra and Trust Stock separately.', 'Üstteki şerit genel toplamları gösterir. Tablodaki her satır bir tedarikçidir; Projects, Direct Order, Missing & Extra ve Trust Stock\'u ayrı görmek için tıklayın.'),
      t('"Due now" is what must be paid now: signed and ready items in full, or the advance (payment rule %) of items waiting for payment. "Due later" is everything not signed or not ready yet.', '"Due now" şimdi ödenmesi gerekendir: imzalı ve hazır kalemlerin tamamı veya ödeme bekleyen kalemlerin avansı (payment rule %). "Due later" henüz imzalanmamış ya da hazır olmayan her şeydir.'),
      t('A red number means more was paid than the price. The red "items to fix" button lists every payment that does not fit its price, and payment rules that cannot be read.', 'Kırmızı rakam, fiyattan fazla ödendiği anlamına gelir. Kırmızı "items to fix" düğmesi fiyatına uymayan tüm ödemeleri ve okunamayan ödeme kurallarını listeler.'),
      t('Search a supplier, show only those with something due now, or show the suppliers with no items too. "Export Excel" downloads the table and the check list.', 'Tedarikçi arayın, yalnızca şimdi ödenecek olanları gösterin veya hiç kalemi olmayan tedarikçileri de açın. "Export Excel" tabloyu ve kontrol listesini indirir.'),
    ],
    data: [
      t('Computed live from the Production Board (linked with the Trust System) and Trust Stock. Price is the invoice when entered, else the PF; paid is Paid 1 + Paid 2.', 'Production Board (Trust System ile bağlı) ve Trust Stock\'tan canlı hesaplanır. Fiyat, girildiyse fatura, yoksa PF\'tir; ödenen Paid 1 + Paid 2\'dir.'),
      t('Deleted items, projects and cases are left out.', 'Silinmiş kalemler, projeler ve case\'ler dahil edilmez.'),
    ],
  },
  '/expenses': {
    title: t('Expenses', 'Giderler'),
    purpose: t('Project and company expenses, and whether they are paid.', 'Proje ve şirket giderleri ve ödenip ödenmedikleri.'),
    steps: [
      t('"New Expense": category, amount, currency, date, project and supplier.', '"New Expense": kategori, tutar, para birimi, tarih, proje ve tedarikçi.'),
      t('Mark an expense paid or unpaid from its row.', 'Satırından gideri ödendi veya ödenmedi olarak işaretleyin.'),
    ],
    data: [t('Expenses entered in T-ERP.', 'T-ERP\'ye girilen giderler.')],
  },
  '/tlines-pm/installation': {
    title: t('Installation Plan', 'Montaj Planı'),
    purpose: t('When and by whom each project is installed, with the teams and their availability.', 'Her projenin ne zaman ve kim tarafından kurulacağı; ekipler ve müsaitlikleriyle.'),
    steps: [
      t('"Dashboard" shows what starts soon, what is installing now and what needs attention (overdue, double-booked).', '"Dashboard" yakında başlayanları, şu an kurulanları ve dikkat gerekenleri (gecikmiş, çift rezervasyon) gösterir.'),
      t('"Project Register" is the full list; "Add from projects" or "Add manually" adds a project.', '"Project Register" tam listedir; "Add from projects" veya "Add manually" proje ekler.'),
      t('"Gantt Chart" shows the plan on a timeline; "Teams" manages the installers.', '"Gantt Chart" planı zaman çizelgesinde gösterir; "Teams" montajcıları yönetir.'),
      t('"Export Excel" downloads the plan.', '"Export Excel" planı indirir.'),
    ],
    data: [t('Installations in T-ERP, started from the projects on the Dashboard.', 'T-ERP\'deki montajlar; Dashboard\'daki projelerden başlatılır.')],
  },
  '/customers': {
    title: t('Customers', 'Müşteriler'),
    purpose: t('The customer directory.', 'Müşteri rehberi.'),
    steps: [t('Search, or open a customer to see its contacts, addresses, meetings and follow-ups.', 'Arayın veya kişilerini, adreslerini, toplantılarını ve takiplerini görmek için bir müşteriyi açın.')],
    data: [t('Customers in T-ERP.', 'T-ERP\'deki müşteriler.')],
  },
  '/customers/[id]': {
    title: t('Customer', 'Müşteri'),
    purpose: t('One customer: contacts, addresses, projects, meetings and follow-ups.', 'Tek müşteri: kişiler, adresler, projeler, toplantılar ve takipler.'),
    steps: [t('Add contacts, addresses, meetings or follow-ups from their sections.', 'Kişi, adres, toplantı veya takipleri kendi bölümlerinden ekleyin.')],
    data: [t('The customer record in T-ERP.', 'T-ERP\'deki müşteri kaydı.')],
  },
  '/clients': {
    title: t('Corporate Clients', 'Kurumsal Müşteriler'),
    purpose: t('The company\'s client accounts (regions) and the services each one has.', 'Şirketin müşteri hesapları (bölgeler) ve her birinin hizmetleri.'),
    steps: [t('"Add Client" creates one; edit, deactivate or add a service from its row.', '"Add Client" yeni oluşturur; satırından düzenleyin, pasifleştirin veya hizmet ekleyin.')],
    data: [t('Clients in T-ERP.', 'T-ERP\'deki müşteriler.')],
  },
  '/budgets': {
    title: t('Budgets', 'Bütçeler'),
    purpose: t('Not built yet.', 'Henüz yapılmadı.'),
    steps: [],
    data: [],
  },
  '/invoices': {
    title: t('Invoices', 'Faturalar'),
    purpose: t('Not built yet.', 'Henüz yapılmadı.'),
    steps: [],
    data: [],
  },
};
