import { t, type GuideMap, type PageGuide } from '../types';

// HR, IT, team & roles, settings, admin tools.

const hrLocal = t(
  'Events and orders entered here stay in this browser tab only, until HR gets its own database. Containers are live.',
  'Buraya girilen etkinlikler ve siparişler, İK\'nın kendi veritabanı olana kadar yalnızca bu tarayıcı sekmesinde kalır. Konteynerler canlıdır.',
);

const ticket: PageGuide = {
  title: t('IT Tickets', 'IT Talepleri'),
  purpose: t('Ask IT for help, and follow your requests until they are solved.', 'IT\'den yardım isteyin ve talepleriniz çözülene kadar takip edin.'),
  steps: [
    t('"New request": subject, category, priority, needed-by date; attach screenshots or files.', '"New request": konu, kategori, öncelik, ihtiyaç tarihi; ekran görüntüsü veya dosya ekleyin.'),
    t('Open a ticket to see its messages and status; IT marks it Solved or Not Solved.', 'Mesajlarını ve durumunu görmek için talebi açın; IT onu Solved veya Not Solved olarak işaretler.'),
    t('Closed tickets move to "History".', 'Kapanan talepler "History"ye geçer.'),
  ],
  data: [t('Tickets stored in T-ERP.', 'T-ERP\'de saklanan talepler.')],
};

const itItems: PageGuide = {
  title: t('IT Items Library', 'IT Envanteri'),
  purpose: t('Every computer, monitor, phone and device: where it is, who holds it and its condition.', 'Tüm bilgisayar, monitör, telefon ve cihazlar: nerede olduğu, kimde olduğu ve durumu.'),
  steps: [
    t('Filter by category (PCs, Laptops, Monitors, Phones…) or search.', 'Kategoriye (PCs, Laptops, Monitors, Phones…) göre filtreleyin veya arayın.'),
    t('"Add Item" registers a device; open one to edit it, assign it to a person or group it into a set.', '"Add Item" cihaz kaydeder; düzenlemek, birine atamak veya bir sete gruplamak için birini açın.'),
    t('"Print labels" prints QR stickers to put on the devices.', '"Print labels" cihazlara yapıştırılacak QR etiketlerini yazdırır.'),
  ],
  data: [t('The IT inventory in T-ERP; the assignment history is kept for every item.', 'T-ERP\'deki IT envanteri; her cihazın atama geçmişi saklanır.')],
};

const itStaff: PageGuide = {
  title: t('IT Staff', 'IT Personeli'),
  purpose: t('Every staff member with the IT assets, phone line, mailbox and subscriptions they hold.', 'Her personel ve elindeki IT varlıkları, telefon hattı, posta kutusu ve abonelikleri.'),
  steps: [
    t('Open a person to see and assign their items.', 'Cihazlarını görmek ve atamak için bir kişiyi açın.'),
    t('"Invite to team" sends an invitation to a new member.', '"Invite to team" yeni üyeye davet gönderir.'),
  ],
  data: [t('User accounts and the IT inventory in T-ERP.', 'T-ERP\'deki kullanıcı hesapları ve IT envanteri.')],
};

const team: PageGuide = {
  title: t('Team & Staff', 'Ekip ve Personel'),
  purpose: t('Every user account: role, company side, region, manager and whether it is active.', 'Tüm kullanıcı hesapları: rol, şirket tarafı, bölge, yönetici ve aktif olup olmadığı.'),
  steps: [
    t('"Invite Member" sends an email invitation with the role and region.', '"Invite Member" rol ve bölgeyle e-posta daveti gönderir.'),
    t('Edit a member to change the role, company side (T-Lines / Trust Lines), regions and service lines.', 'Rolü, şirket tarafını (T-Lines / Trust Lines), bölgeleri ve hizmet hatlarını değiştirmek için üyeyi düzenleyin.'),
    t('Open a profile to see the person\'s details and activity log.', 'Kişinin bilgilerini ve hareket kaydını görmek için profili açın.'),
  ],
  data: [t('User accounts in T-ERP.', 'T-ERP\'deki kullanıcı hesapları.')],
  tips: [t('What a role can see and do is set on the Roles page, not here.', 'Bir rolün neyi görüp yapabileceği burada değil, Roles sayfasında ayarlanır.')],
};

export const PEOPLE_GUIDES: GuideMap = {
  '/hr': {
    title: t('HR Dashboard', 'İK Panosu'),
    purpose: t('Today in HR: who is away, upcoming events, orders and incoming containers.', 'İK\'da bugün: kim izinde, yaklaşan etkinlikler, siparişler ve gelen konteynerler.'),
    steps: [t('Add events or orders from their cards; "View All" opens the full list.', 'Kartlarından etkinlik veya sipariş ekleyin; "View All" tam listeyi açar.')],
    data: [t('Leave requests from HR Requests, containers from Logistics.', 'İzinler HR Requests\'ten, konteynerler Logistics\'ten.'), hrLocal],
  },
  '/hr/calendar': {
    title: t('HR Calendar', 'İK Takvimi'),
    purpose: t('Company events, vacations and sick days on a calendar.', 'Şirket etkinlikleri, izinler ve hastalık günleri takvimde.'),
    steps: [t('"Create event" adds an event; switch between day and month views.', '"Create event" etkinlik ekler; gün ve ay görünümleri arasında geçiş yapın.')],
    data: [hrLocal],
  },
  '/hr/orders': {
    title: t('HR Orders', 'İK Siparişleri'),
    purpose: t('Office orders HR follows, with their delivery status.', 'İK\'nın takip ettiği ofis siparişleri ve teslimat durumları.'),
    steps: [t('"New Order": item, reference and delivery date.', '"New Order": ürün, referans ve teslim tarihi.')],
    data: [hrLocal],
  },
  '/hr/staff': {
    title: t('Staff Members', 'Personel'),
    purpose: t('Every staff member with birth date, start date, vacation days used and left, and extra hours.', 'Tüm personel: doğum tarihi, işe başlama tarihi, kullanılan ve kalan izin günleri, fazla mesai.'),
    steps: [t('Open a profile, send an email, or "Invite to team".', 'Profili açın, e-posta gönderin veya "Invite to team".')],
    data: [t('User accounts and HR requests in T-ERP.', 'T-ERP\'deki kullanıcı hesapları ve İK talepleri.')],
  },
  '/hr/requests': {
    title: t('HR Requests', 'İK Talepleri'),
    purpose: t('Leave, sick-day and other requests to HR, and their approval.', 'İzin, hastalık ve diğer İK talepleri ve onayları.'),
    steps: [
      t('"New request": type, dates and a note; attach a file if needed.', '"New request": tür, tarihler ve not; gerekirse dosya ekleyin.'),
      t('Switch between Mine, My team and Everyone. Managers approve from My Approvals.', 'Mine, My team ve Everyone arasında geçiş yapın. Yöneticiler My Approvals\'tan onaylar.'),
    ],
    data: [t('Requests stored in T-ERP.', 'T-ERP\'de saklanan talepler.')],
  },
  '/hr/reports': {
    title: t('HR Reports', 'İK Raporları'),
    purpose: t('Attendance per person: days present, hours, late, absent, vacation, sick and personal days.', 'Kişi başına devam durumu: gelinen gün, saat, geç kalma, devamsızlık, izin, hastalık ve mazeret günleri.'),
    steps: [t('Pick the period; "Export CSV" downloads the table.', 'Dönemi seçin; "Export CSV" tabloyu indirir.')],
    data: [t('Time punches, shifts and HR requests in T-ERP.', 'T-ERP\'deki giriş-çıkış kayıtları, vardiyalar ve İK talepleri.')],
  },

  '/it/items': itItems,
  '/it/items/[id]': {
    ...itItems,
    title: t('IT item', 'IT cihazı'),
    purpose: t('One device: its details, specifications, who holds it, its set and its history.', 'Tek cihaz: bilgileri, özellikleri, kimde olduğu, ait olduğu set ve geçmişi.'),
  },
  '/it/phones': {
    title: t('Phone Numbers', 'Telefon Numaraları'),
    purpose: t('Company phone lines and who uses each one.', 'Şirket telefon hatları ve her birini kimin kullandığı.'),
    steps: [
      t('Filter by firm, assigned or available. "New Number" adds a line; "Import" brings in a list.', 'Firmaya, atanmış veya boş olana göre filtreleyin. "New Number" hat ekler; "Import" liste getirir.'),
      t('Open a line to assign it to a person; retire it to move it to History.', 'Birine atamak için hattı açın; History\'ye taşımak için emekliye ayırın.'),
    ],
    data: [t('Phone lines stored in T-ERP.', 'T-ERP\'de saklanan telefon hatları.')],
  },
  '/it/mails': {
    title: t('Mailboxes', 'Posta Kutuları'),
    purpose: t('The company email addresses on Purelymail.', 'Purelymail\'deki şirket e-posta adresleri.'),
    steps: [
      t('"New Email" creates a mailbox on a domain.', '"New Email" bir alan adında posta kutusu oluşturur.'),
      t('"Change password" or "Delete mailbox" from its row. "Refresh" reloads the list.', 'Satırından "Change password" veya "Delete mailbox". "Refresh" listeyi yeniler.'),
    ],
    data: [t('Read and changed live on Purelymail.', 'Purelymail üzerinde canlı okunur ve değiştirilir.')],
  },
  '/it/subscriptions': {
    title: t('Subscriptions', 'Abonelikler'),
    purpose: t('Software subscriptions: who uses them, seats left, the card they are paid with and the next renewal.', 'Yazılım abonelikleri: kimlerin kullandığı, kalan koltuk, ödendiği kart ve sonraki yenileme.'),
    steps: [
      t('"New Subscriptions" adds one; open it to add users or change the team size.', '"New Subscriptions" yeni ekler; kullanıcı eklemek veya ekip boyutunu değiştirmek için açın.'),
      t('Cancelled subscriptions move to "History".', 'İptal edilen abonelikler "History"ye geçer.'),
    ],
    data: [t('Subscriptions stored in T-ERP.', 'T-ERP\'de saklanan abonelikler.')],
  },
  '/it/staff': itStaff,
  '/it/staff/[id]': {
    ...itStaff,
    title: t('Staff member IT assets', 'Personel IT varlıkları'),
    purpose: t('One person\'s devices, phone line, mailbox and subscriptions.', 'Bir kişinin cihazları, telefon hattı, posta kutusu ve abonelikleri.'),
  },
  '/it/tickets': ticket,
  '/it/tickets/[id]': ticket,

  '/team': team,
  '/team/[id]': {
    ...team,
    title: t('Team member', 'Ekip üyesi'),
    purpose: t('One person\'s account details and their activity log.', 'Bir kişinin hesap bilgileri ve hareket kaydı.'),
  },
  '/roles': {
    title: t('Roles & Permissions', 'Roller ve Yetkiler'),
    purpose: t('What each role can see and do. Every switch here is one permission.', 'Her rolün neyi görüp yapabileceği. Buradaki her anahtar bir yetkidir.'),
    steps: [
      t('Pick a role on the left to see its switches.', 'Anahtarlarını görmek için soldan bir rol seçin.'),
      t('Turn switches on or off, then "Save changes". "Discard" undoes what you have not saved.', 'Anahtarları açıp kapatın, ardından "Save changes". "Discard" kaydetmediklerinizi geri alır.'),
      t('"Add Role" creates a new role.', '"Add Role" yeni rol oluşturur.'),
    ],
    data: [t('Roles and permissions stored in T-ERP. Changes apply on the users\' next page load.', 'T-ERP\'de saklanan roller ve yetkiler. Değişiklikler kullanıcıların bir sonraki sayfa yüklemesinde geçerli olur.')],
  },
  '/settings': {
    title: t('Settings', 'Ayarlar'),
    purpose: t('Your profile, password, theme, signature, email sending and Google account; for admins, company settings.', 'Profiliniz, şifreniz, tema, imzanız, e-posta gönderimi ve Google hesabınız; yöneticiler için şirket ayarları.'),
    steps: [
      t('Profile: name, photo and password. Draw or upload your signature (used when you approve).', 'Profile: ad, fotoğraf ve şifre. İmzanızı çizin veya yükleyin (onaylarken kullanılır).'),
      t('Preferences: theme, and "Hide amounts" to hide money on screen.', 'Preferences: tema ve ekrandaki tutarları gizlemek için "Hide amounts".'),
      t('Email sending: connect your mailbox so emails to contacts go out from you. Google: connect to sync your meetings.', 'Email sending: kişilere giden e-postaların sizden çıkması için posta kutunuzu bağlayın. Google: toplantılarınızı eşitlemek için bağlayın.'),
    ],
    data: [t('Your profile and settings in T-ERP.', 'T-ERP\'deki profiliniz ve ayarlarınız.')],
  },
  '/audit': {
    title: t('Audit Log', 'Denetim Kaydı'),
    purpose: t('Who changed what and when, with the value before and after.', 'Kim neyi ne zaman değiştirdi; önceki ve sonraki değerle.'),
    steps: [t('Filter by action, user or project; open an entry to compare Before and After.', 'İşleme, kullanıcıya veya projeye göre filtreleyin; Before ve After\'ı karşılaştırmak için bir kaydı açın.')],
    data: [t('Written by T-ERP on every important change.', 'Her önemli değişiklikte T-ERP tarafından yazılır.')],
  },
  '/data-alerts': {
    title: t('Data Alerts', 'Veri Uyarıları'),
    purpose: t('Data that looks wrong: e.g. two deals with the same project number, or a board card no system knows.', 'Hatalı görünen veriler: örneğin aynı proje numarasına sahip iki anlaşma veya hiçbir sistemin tanımadığı bir pano kartı.'),
    steps: [
      t('Fix the data where it lives (open the record), then the alert clears on the next run.', 'Veriyi bulunduğu yerde düzeltin (kaydı açın); uyarı bir sonraki kontrolde kalkar.'),
      t('"It\'s fine" hides an alert that is correct as it is; "Back to open" brings it back.', '"It\'s fine" doğru olan bir uyarıyı gizler; "Back to open" geri getirir.'),
    ],
    data: [t('Checks run every day over T-ERP data; managers can also run them now.', 'Kontroller her gün T-ERP verileri üzerinde çalışır; yöneticiler hemen de çalıştırabilir.')],
  },
  '/clickup-review': {
    title: t('ClickUp Review', 'ClickUp İncelemesi'),
    purpose: t('What the ClickUp sync could not bring in on its own and needs a person to decide.', 'ClickUp eşitlemesinin kendi başına getiremediği ve bir kişinin karar vermesi gereken kayıtlar.'),
    steps: [
      t('"Held contacts": decide if the ClickUp contact is the same person as the one in T-ERP ("Same person, link") or a new one ("Different, add new").', '"Held contacts": ClickUp kişisinin T-ERP\'deki kişiyle aynı mı ("Same person, link") yoksa yeni mi ("Different, add new") olduğuna karar verin.'),
      t('"Projects waiting for a contact" come in once their contact is decided. "Check now" re-runs the check.', '"Projects waiting for a contact" kişisi kararlaştırılınca gelir. "Check now" kontrolü yeniden çalıştırır.'),
    ],
    data: [t('The nightly ClickUp sync. ClickUp closes at the new year 2027.', 'Gece çalışan ClickUp eşitlemesi. ClickUp 2027 yılbaşında kapanıyor.')],
  },
  '/dropbox-matching': {
    title: t('Dropbox Matching', 'Dropbox Eşleştirme'),
    purpose: t('Finds the Dropbox folder of each project and asks you to confirm the unsure ones.', 'Her projenin Dropbox klasörünü bulur ve emin olunamayanları onaylamanızı ister.'),
    steps: [
      t('"Needs a decision": "Use this" for the right folder, "Link path" to give it yourself, or "No folder".', '"Needs a decision": doğru klasör için "Use this", kendiniz vermek için "Link path" veya "No folder".'),
      t('"Sure matches" are linked already; "Undo" reverses a decision. "Rescan from scratch" starts over.', '"Sure matches" zaten bağlıdır; "Undo" bir kararı geri alır. "Rescan from scratch" baştan tarar.'),
    ],
    data: [t('The folder list of the company Dropbox, matched with T-ERP projects.', 'Şirket Dropbox\'ının klasör listesi, T-ERP projeleriyle eşleştirilir.')],
  },
  '/dropbox-wizard': {
    title: t('Dropbox Folder Wizard', 'Dropbox Klasör Sihirbazı'),
    purpose: t('Create a client or project folder in Dropbox with the standard folder structure.', 'Dropbox\'ta standart klasör yapısıyla müşteri veya proje klasörü oluşturun.'),
    steps: [
      t('Pick an existing client or create a new one.', 'Mevcut bir müşteri seçin veya yeni oluşturun.'),
      t('Pick an existing project folder, or enter the project number, name and address to create one. Check the target path before you create.', 'Mevcut bir proje klasörü seçin veya oluşturmak için proje numarası, adı ve adresini girin. Oluşturmadan önce hedef yolu kontrol edin.'),
    ],
    data: [t('Folders are created in the company Dropbox; nothing is deleted or moved.', 'Klasörler şirket Dropbox\'ında oluşturulur; hiçbir şey silinmez veya taşınmaz.')],
  },
};
