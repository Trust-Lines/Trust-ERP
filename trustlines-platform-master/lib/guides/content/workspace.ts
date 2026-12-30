import { t, type GuideMap } from '../types';

// Dashboard, My Workspace, tasks, approvals, notifications.
export const WORKSPACE_GUIDES: GuideMap = {
  '/dashboard': {
    title: t('Dashboard', 'Dashboard'),
    purpose: t(
      'Every active project on one board, column by stage, from the first opportunity to the finished installation. Use it to see where each job is and what needs you next.',
      'Tüm aktif projeler, aşamalara göre sütunlar hâlinde tek bir panoda: ilk fırsattan tamamlanan montaja kadar. Her işin nerede olduğunu ve sırada sizden ne beklendiğini buradan görürsünüz.',
    ),
    steps: [
      t('Each column is a stage (Clients Opportunity, Finalization, To Production, In Production, Shipped, Installation, Completed). Cards move on their own as the project moves.', 'Her sütun bir aşamadır (Clients Opportunity, Finalization, To Production, In Production, Shipped, Installation, Completed). Proje ilerledikçe kart kendiliğinden yer değiştirir.'),
      t('Active Opportunity, after Clients Opportunity: once one of a customer\'s deals moves to Deal closed, its other open deals (not won, not lost) show there — key client or not. Counts from 30/12/2026 on; a customer with no closed deal doesn\'t come to the board. Any card can be moved between Clients Opportunity and Active Opportunity by hand (card → Stage, or drag).', 'Clients Opportunity\'den sonra Active Opportunity: bir müşterinin bir fırsatı Deal closed olunca, diğer açık fırsatları (kazanılmamış, kaybedilmemiş) burada görünür — ana müşteri olsun olmasın. 30/12/2026\'dan itibaren sayılır; kapanmış işi olmayan müşteri panoya gelmez. Kartlar Clients Opportunity ile Active Opportunity arasında elle taşınabilir (kart → Stage veya sürükleyerek).'),
      t('Under the branch on each card: which year\'s project it is ("2026 · H2"). Trust cards take it from the Trust System; for the others set it in the card window → Year. The Year filter on top shows one year (or "No year").', 'Her kartta bölge etiketinin altında projenin yılı yazar ("2026 · H2"). Trust kartları bunu Trust System\'den alır; diğerlerinde kart penceresinde Year alanından girilir. Üstteki Year filtresi tek bir yılı (veya "No year") gösterir.'),
      t('Use the filters at the top (company, region, PM, stage) to narrow the board.', 'Panoyu daraltmak için üstteki filtreleri (şirket, bölge, PM, aşama) kullanın.'),
      t('Click a card to open its details: one tab per stage the project has reached, plus its tasks.', 'Bir karta tıklayınca detayı açılır: projenin ulaştığı her aşama için bir sekme ve görevleri.'),
      t('From a card you can set the PM, the install date, put it on hold or archive it.', 'Karttan PM atayabilir, montaj tarihini girebilir, projeyi beklemeye alabilir veya arşivleyebilirsiniz.'),
      t('"New project" opens a quick form that registers the job and sends it to the Trust System.', '"New project" işi kaydeden ve Trust System\'e gönderen hızlı formu açar.'),
      t('A deal that moves to Ready to start or Deal closed on the CRM Board makes the red "New won deals" button appear next to Print, with their number. Open it: "Add to board" gives the job its own card (pick its code, stage and the Trust projects / plan rows it stands for); "Not on the board" stops the question. A job already on the board as a Trust card (e.g. P12P-R) is not asked about.', 'CRM Panosunda Ready to start veya Deal closed aşamasına geçen fırsat olunca Print düğmesinin yanında sayılı kırmızı "New won deals" düğmesi çıkar. Açın: "Add to board" işe kendi kartını verir (kodunu, aşamasını ve temsil ettiği Trust projelerini / plan satırlarını seçersiniz); "Not on the board" soruyu kapatır. Panoda Trust kartı olarak zaten bulunan iş (ör. P12P-R) sorulmaz.'),
      t('"Find a project…" box next to it: type a number or name and the board scrolls to the card, which lights up. More than one card (a partly shipped project\'s two cards): ‹ › or Enter go to the next. A Partial Shipped card opens on After Closed → Shipping.', 'Yanındaki "Find a project…" kutusu: numara veya ad yazın, pano karta gider ve kart yanıp söner. Birden fazla kart varsa (kısmi sevk edilen projenin iki kartı) ‹ › veya Enter ile sonrakine geçin. Partial Shipped kartı After Closed → Shipping sekmesinde açılır.'),
    ],
    data: [
      t('Projects and their stages come from T-ERP projects, the Production Board and the CRM (opportunities).', 'Projeler ve aşamaları T-ERP projelerinden, Production Board\'dan ve CRM\'den (fırsatlar) gelir.'),
      t('Production and shipping status is read from the Production Board, which is linked live with the Trust System.', 'Üretim ve sevkiyat durumu, Trust System ile canlı bağlı olan Production Board\'dan okunur.'),
      t('Installation dates come from the Installation Plan. The warning badge comes from Data Alerts.', 'Montaj tarihleri Installation Plan\'dan gelir. Uyarı rozeti Data Alerts\'ten gelir.'),
      t('Deals added to the board by hand are kept in T-ERP (one card per job, e.g. 12P-R and 12P-W-ST2 separately); the Trust System and the plan are not changed.', 'Panoya elle eklenen fırsatlar T-ERP\'de tutulur (her iş için bir kart, ör. 12P-R ve 12P-W-ST2 ayrı ayrı); Trust System ve plan değişmez.'),
    ],
    tips: [
      t('You only see the side of the business your role is allowed to see; amounts appear only with the right permission.', 'Yalnızca rolünüzün görmesine izin verilen tarafı görürsünüz; tutarlar yalnızca ilgili yetkiyle görünür.'),
    ],
  },

  '/workspace': {
    title: t('My Workspace', 'Çalışma Alanım'),
    purpose: t(
      'Your personal start page: your open tasks, the approvals and signatures waiting for you, and the numbers for your region.',
      'Kişisel başlangıç sayfanız: açık görevleriniz, sizi bekleyen onaylar ve imzalar, bölgenizin rakamları.',
    ),
    steps: [
      t('Check "My Tasks" first; "View All" opens the full task list.', 'Önce "My Tasks" bölümüne bakın; "View All" tüm görev listesini açar.'),
      t('"PO to Sign" and "PF to Sign" list the documents waiting for your signature; open one to review and sign.', '"PO to Sign" ve "PF to Sign" imzanızı bekleyen belgeleri listeler; birini açıp inceleyip imzalayın.'),
      t('Use the chart switch (Monthly / Quarterly) and the region picker to read the project counts.', 'Proje sayılarını okumak için grafik anahtarını (Monthly / Quarterly) ve bölge seçiciyi kullanın.'),
    ],
    data: [
      t('Tasks come from the task list, approvals from project documents, counts from T-ERP projects.', 'Görevler görev listesinden, onaylar proje belgelerinden, sayılar T-ERP projelerinden gelir.'),
    ],
  },

  '/workspace/tasks': {
    title: t('My Tasks', 'Görevlerim'),
    purpose: t('Everything assigned to you in one list: tasks, follow-ups and items waiting on you across projects and deals.', 'Size atanan her şey tek listede: görevler, takipler ve proje ile fırsatlarda sizi bekleyen işler.'),
    steps: [
      t('Filter by status, due date (Overdue, Due today, Due in 7 days), department or project.', 'Duruma, bitiş tarihine (Overdue, Due today, Due in 7 days), departmana veya projeye göre filtreleyin.'),
      t('Click a row to see the details and jump to the project or deal it belongs to.', 'Detayı görmek ve bağlı olduğu proje veya fırsata gitmek için satıra tıklayın.'),
      t('Mark a task Done when it is finished.', 'Bitince görevi Done olarak işaretleyin.'),
    ],
    data: [
      t('Collected from Tasks, CRM tasks, approvals and project follow-ups in T-ERP.', 'T-ERP\'deki Tasks, CRM görevleri, onaylar ve proje takiplerinden toplanır.'),
    ],
  },

  '/workspace/approvals': {
    title: t('My Approvals', 'Onaylarım'),
    purpose: t('Documents and HR requests that need your approval.', 'Onayınızı bekleyen belgeler ve İK talepleri.'),
    steps: [
      t('Click "Review" to open the file preview.', 'Dosya önizlemesini açmak için "Review"a tıklayın.'),
      t('Approve, or Reject with a reason. Your saved signature is used when you approve.', 'Onaylayın veya gerekçe yazarak reddedin. Onaylarken kayıtlı imzanız kullanılır.'),
      t('Filter by source or status to see past decisions.', 'Geçmiş kararları görmek için kaynağa veya duruma göre filtreleyin.'),
    ],
    data: [
      t('Project document approvals and HR requests in T-ERP. Files open from the project\'s Dropbox folder, view only.', 'T-ERP\'deki proje belge onayları ve İK talepleri. Dosyalar projenin Dropbox klasöründen, yalnızca görüntüleme olarak açılır.'),
    ],
    tips: [t('Set your signature once in Settings → Profile.', 'İmzanızı bir kez Settings → Profile\'dan ayarlayın.')],
  },

  '/workspace/calendar': {
    title: t('Calendar & Meetings', 'Takvim ve Toplantılar'),
    purpose: t('Your meetings and task due dates on one calendar.', 'Toplantılarınız ve görev bitiş tarihleriniz tek takvimde.'),
    steps: [
      t('"Schedule meeting" or "Create event" adds a new one.', '"Schedule meeting" veya "Create event" yeni bir kayıt ekler.'),
      t('"Sync now" pulls the latest meetings from your Google account.', '"Sync now" Google hesabınızdaki son toplantıları çeker.'),
      t('Open a meeting to join it or see its recording and transcript.', 'Katılmak veya kaydını ve dökümünü görmek için toplantıyı açın.'),
    ],
    data: [
      t('Your Google Calendar (connect it in Settings) and the tasks assigned to you in T-ERP.', 'Google Takviminiz (Settings\'ten bağlanır) ve T-ERP\'de size atanan görevler.'),
    ],
  },

  '/workspace/messages': {
    title: t('Messages', 'Mesajlar'),
    purpose: t('Messages between team members. Not built yet: T-ERP has no person-to-person messaging so far.', 'Ekip üyeleri arasındaki mesajlar. Henüz yapılmadı: T-ERP\'de şu an kişiden kişiye mesajlaşma yok.'),
    steps: [],
    data: [],
  },

  '/workspace/notifications': {
    title: t('Notifications', 'Bildirimler'),
    purpose: t('Everything the system told you: approvals, assignments, mentions, alerts.', 'Sistemin size bildirdiği her şey: onaylar, atamalar, etiketlemeler, uyarılar.'),
    steps: [
      t('Click a notification to open the page it is about; it is marked as read.', 'Bir bildirime tıklayınca ilgili sayfa açılır ve okundu olarak işaretlenir.'),
      t('The number on the bell in the top bar is your unread count.', 'Üst bardaki zilin üstündeki sayı okunmamış bildirim sayınızdır.'),
    ],
    data: [t('Created by T-ERP when something happens that concerns you.', 'Sizi ilgilendiren bir şey olduğunda T-ERP tarafından oluşturulur.')],
  },

  '/tasks': {
    title: t('Tasks', 'Görevler'),
    purpose: t('Create tasks, assign them to people and follow them until they are done.', 'Görev oluşturun, kişilere atayın ve bitene kadar takip edin.'),
    steps: [
      t('"New task": write the task, pick a project (optional), who does it and the due date. Mention people to notify them.', '"New task": görevi yazın, (isteğe bağlı) bir proje, yapacak kişiyi ve bitiş tarihini seçin. Haber vermek istediğiniz kişileri etiketleyin.'),
      t('Switch between "Assigned to me", "Created by me" and "Mentioning me".', '"Assigned to me", "Created by me" ve "Mentioning me" arasında geçiş yapın.'),
      t('Change the status (To Do, In Progress, Done) as work moves.', 'İş ilerledikçe durumu (To Do, In Progress, Done) değiştirin.'),
    ],
    data: [t('Tasks are stored in T-ERP.', 'Görevler T-ERP\'de tutulur.')],
  },

  '/approvals': {
    title: t('Approvals', 'Onaylar'),
    purpose: t('The company-wide approvals inbox: every document waiting for a decision.', 'Şirket geneli onay kutusu: karar bekleyen tüm belgeler.'),
    steps: [
      t('Filter by status, owner or priority; save a filter set as a view.', 'Duruma, sahibine veya önceliğe göre filtreleyin; filtreyi görünüm olarak kaydedin.'),
      t('Open a request to preview the file, then Approve or Reject with a reason.', 'Dosyayı önizlemek için talebi açın, ardından onaylayın veya gerekçeyle reddedin.'),
      t('Select rows to change status, assign an owner or archive in bulk.', 'Toplu olarak durum değiştirmek, sahip atamak veya arşivlemek için satırları seçin.'),
    ],
    data: [
      t('Document approvals on T-ERP projects; files open view-only from Dropbox.', 'T-ERP projelerindeki belge onayları; dosyalar Dropbox\'tan yalnızca görüntüleme olarak açılır.'),
    ],
  },
};
