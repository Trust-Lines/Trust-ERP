import { t, type GuideMap, type PageGuide } from '../types';

const campaignForm: PageGuide = {
  title: t('Campaign form', 'Kampanya formu'),
  purpose: t('Create or edit an event or campaign and its public survey page.', 'Bir etkinlik veya kampanyayı ve herkese açık anket sayfasını oluşturun ya da düzenleyin.'),
  steps: [
    t('Fill in the name, type, dates and US location.', 'Adı, türü, tarihleri ve ABD\'deki konumu girin.'),
    t('Pick a survey page template; the preview on the right shows what visitors will see.', 'Bir anket sayfası şablonu seçin; sağdaki önizleme ziyaretçilerin göreceğini gösterir.'),
    t('Save as Draft, or "Make Active" to open the survey link.', 'Taslak olarak kaydedin veya anket bağlantısını açmak için "Make Active"e basın.'),
  ],
  data: [t('Stored in T-ERP; locations are looked up with the address search.', 'T-ERP\'de saklanır; konumlar adres aramasıyla bulunur.')],
};

const leadForm: PageGuide = {
  title: t('Opportunity / intake form', 'Fırsat / ön görüşme formu'),
  purpose: t('Record a new opportunity from a meeting or call, step by step, or edit an existing one.', 'Bir toplantı veya görüşmeden gelen yeni fırsatı adım adım kaydedin ya da mevcut olanı düzenleyin.'),
  steps: [
    t('Go through the steps: project setup, site, customer, lead details, scope, files, checklist.', 'Adımları sırayla doldurun: proje kurulumu, saha, müşteri, fırsat detayları, kapsam, dosyalar, kontrol listesi.'),
    t('Drop plans or photos in the files step; add a Matterport link if there is one.', 'Dosyalar adımında planları veya fotoğrafları bırakın; varsa Matterport bağlantısını ekleyin.'),
    t('Check the preview and create. On an existing opportunity you can start a Sales Design job and invite a designer.', 'Önizlemeyi kontrol edip oluşturun. Mevcut bir fırsatta Sales Design işi başlatıp tasarımcı davet edebilirsiniz.'),
  ],
  data: [t('Saved to the CRM in T-ERP. Files are uploaded to the project\'s Dropbox folder.', 'T-ERP\'deki CRM\'e kaydedilir. Dosyalar projenin Dropbox klasörüne yüklenir.')],
};

const contactManager: PageGuide = {
  title: t('Contact Manager', 'Kişi Yöneticisi'),
  purpose: t('A searchable list of every contact person with their email, phone, source and state.', 'Tüm kişilerin e-posta, telefon, kaynak ve eyalet bilgileriyle aranabilir listesi.'),
  steps: [
    t('Search or filter by region, source or state.', 'Arayın veya bölgeye, kaynağa ya da eyalete göre filtreleyin.'),
    t('Click a row to open the contact, see its activity and edit it.', 'Kişiyi açmak, hareketlerini görmek ve düzenlemek için satıra tıklayın.'),
  ],
  data: [t('Contacts from the Marketing contact list (prospects) in T-ERP.', 'T-ERP\'deki pazarlama kişi listesinden (prospects).')],
};

const websiteInbox: PageGuide = {
  title: t('Website inbox', 'Web sitesi gelen kutusu'),
  purpose: t('Messages sent through the website contact form and newsletter sign-ups.', 'Web sitesindeki iletişim formundan gelen mesajlar ve bülten kayıtları.'),
  steps: [
    t('Filter by contact form, newsletter or both.', 'İletişim formu, bülten veya ikisine göre filtreleyin.'),
    t('"Add to Contacts" turns a message into a contact; "Open Contact" if it already is one.', '"Add to Contacts" mesajı kişiye çevirir; zaten kişiyse "Open Contact".'),
    t('Add notes or files, mark as new, or "Export to Excel".', 'Not veya dosya ekleyin, yeni olarak işaretleyin ya da "Export to Excel" ile dışa aktarın.'),
  ],
  data: [t('Sent by the company website into T-ERP.', 'Şirket web sitesi tarafından T-ERP\'ye gönderilir.')],
};

export const SALES_GUIDES: GuideMap = {
  '/leads': {
    title: t('CRM Board', 'CRM Panosu'),
    purpose: t('The sales pipeline: every opportunity as a card, moving from first contact to a won or lost deal.', 'Satış hattı: her fırsat bir kart olarak ilk temastan kazanılan veya kaybedilen anlaşmaya kadar ilerler.'),
    steps: [
      t('Drag a card to the next column when the deal moves on.', 'Anlaşma ilerleyince kartı sonraki sütuna sürükleyin.'),
      t('Filter by assignee or region; pick which columns to show.', 'Sorumluya veya bölgeye göre filtreleyin; hangi sütunların görüneceğini seçin.'),
      t('Click a card to open the full opportunity. "Quick Deal" adds a deal in one step.', 'Fırsatın tamamını açmak için karta tıklayın. "Quick Deal" tek adımda anlaşma ekler.'),
      t('"Move to trash" needs a reason; trashed cards can be restored from the Trash.', '"Move to trash" için gerekçe gerekir; çöpe atılan kartlar Trash\'ten geri alınabilir.'),
      t('A deal in Ready to start or Deal closed: open it and press "Add to T-Lines board" to give the job its own card on the dashboard. Pick its code (e.g. 12P-W-ST2), its stage, and the Trust projects / plan rows it stands for.', 'Ready to start veya Deal closed aşamasındaki fırsat: açıp "Add to T-Lines board" düğmesine basın, iş dashboard\'da kendi kartını alır. Kodunu (ör. 12P-W-ST2), aşamasını ve temsil ettiği Trust projelerini / plan satırlarını seçin.'),
    ],
    data: [
      t('Opportunities, contacts and tasks in the T-ERP CRM. Older deals were brought in from ClickUp.', 'T-ERP CRM\'indeki fırsatlar, kişiler ve görevler. Eski anlaşmalar ClickUp\'tan aktarıldı.'),
    ],
  },
  '/leads/new': leadForm,
  '/leads/[id]': leadForm,
  '/leads/trash': {
    title: t('CRM Trash', 'CRM Çöp Kutusu'),
    purpose: t('Opportunities moved to the trash. They are deleted for good after the auto-purge date.', 'Çöpe atılan fırsatlar. Otomatik silme tarihinden sonra kalıcı olarak silinir.'),
    steps: [t('"Restore" puts an opportunity back on the CRM Board; "Delete" removes it now.', '"Restore" fırsatı CRM Panosuna geri koyar; "Delete" hemen siler.')],
    data: [t('Trashed opportunities in the T-ERP CRM.', 'T-ERP CRM\'inde çöpe atılmış fırsatlar.')],
  },
  '/sales-clients': {
    title: t('Clients & Leads', 'Müşteriler ve Adaylar'),
    purpose: t('Every person and company Sales works with, in one place. Clients have a won deal (Closed Won or Working on it Trust) or a project; Leads have a potential or opportunity but no win yet. Brand spellings ("teddys", "Teddy\'s Market") are shown as one brand.', 'Satışın çalıştığı her kişi ve şirket tek yerde. Client: kazanılmış işi (Closed Won ya da Working on it Trust) veya projesi olan; Lead: potential veya opportunity\'si olan ama henüz kazanılmamış. Markanın farklı yazılışları ("teddys", "Teddy\'s Market") tek marka olarak görünür.'),
    steps: [
      t('Pick a tab: Clients, Leads, Opportunities, Potentials or Brands. The filters stay when you change tab.', 'Bir sekme seçin: Clients, Leads, Opportunities, Potentials veya Brands. Sekme değişince filtreler kalır.'),
      t('Filter by brand, region, owner, stage and date; "Needs follow-up" shows open deals untouched for 30+ days.', 'Marka, bölge, sorumlu, aşama ve tarihe göre filtreleyin; "Needs follow-up" 30+ gündür dokunulmamış açık işleri gösterir.'),
      t('Click a row: a panel opens with all of that client\'s projects, opportunities, potentials, brands and contacts.', 'Bir satıra tıklayın: o müşterinin tüm projeleri, opportunity\'leri, potential\'ları, markaları ve kontakları açılır.'),
      t('"Save view" keeps the current filters in this browser; the address bar link opens the same list for anyone.', '"Save view" filtreleri bu tarayıcıda saklar; adres çubuğundaki link aynı listeyi herkese açar.'),
      t('"Fix data" (with the switch): tick the records of one client (a client and a lead too) → "Merge clients", pick the one to keep and the name; tick brands → "Set brand name" writes one spelling on every record. Suggestions list likely duplicates; Fix history has Undo for each fix.', '"Fix data" (yetkiyle): bir müşterinin kayıtlarını işaretleyin (client ve lead birlikte de olur) → "Merge clients", kalacak kaydı ve adı seçin; markaları işaretleyin → "Set brand name" tek yazılışı her kayda yazar. Öneriler olası tekrarları listeler; Fix history\'de her düzeltmenin Undo\'su vardır.'),
    ],
    data: [t('Read from the CRM (opportunities, potentials, contacts) and the linked projects. Nothing is changed here. Deal values show only with the "See deal values" switch.', 'CRM\'den (opportunity, potential, kontaklar) ve bağlı projelerden okunur. Burada hiçbir şey değişmez. Tutarlar yalnızca "See deal values" yetkisiyle görünür.')],
  },
  '/sales-dashboard': {
    title: t('Sales Reports', 'Satış Raporları'),
    purpose: t('How sales are going: open deals by stage and region, win rate, and deals nobody has touched for a while.', 'Satışların durumu: aşama ve bölgeye göre açık anlaşmalar, kazanma oranı ve bir süredir dokunulmamış anlaşmalar.'),
    steps: [
      t('Pick a region and a quarter at the top.', 'Üstten bir bölge ve çeyrek seçin.'),
      t('Read the stage and region charts; "Days since last touch" shows deals that need a follow-up.', 'Aşama ve bölge grafiklerini okuyun; "Days since last touch" takip gereken anlaşmaları gösterir.'),
      t('"Open the CRM" jumps to the board.', '"Open the CRM" panoya götürür.'),
    ],
    data: [t('Calculated from the CRM: opportunities, their activity and tasks.', 'CRM\'den hesaplanır: fırsatlar, hareketleri ve görevleri.')],
  },
  '/sales-tasks': {
    title: t('Sales Tasks', 'Satış Görevleri'),
    purpose: t('Follow-up tasks on deals and leads.', 'Anlaşma ve fırsatlardaki takip görevleri.'),
    steps: [
      t('"New Task": pick the deal or lead, the assignee and the due date.', '"New Task": anlaşmayı veya fırsatı, sorumluyu ve bitiş tarihini seçin.'),
      t('Filter by status or assignee; "Mark done" when finished, "Re-open" if needed.', 'Duruma veya sorumluya göre filtreleyin; bitince "Mark done", gerekirse "Re-open".'),
    ],
    data: [t('CRM tasks in T-ERP.', 'T-ERP\'deki CRM görevleri.')],
  },
  '/sales-projects': {
    title: t('Opportunity Handoffs', 'Fırsat Devirleri'),
    purpose: t('Opportunities Marketing has handed to Sales: accept them, start the design and close the deal.', 'Pazarlamanın satışa devrettiği fırsatlar: kabul edin, tasarımı başlatın ve anlaşmayı kapatın.'),
    steps: [
      t('"Accept" a handoff, or "Return to Marketing" with a reason.', 'Devri kabul edin ("Accept") veya gerekçeyle pazarlamaya geri gönderin ("Return to Marketing").'),
      t('"Start Design" opens a design job; "Move to Negotiation" when the offer is out.', '"Start Design" bir tasarım işi açar; teklif gidince "Move to Negotiation".'),
      t('Finish with "Close Won" or "Close Lost".', '"Close Won" veya "Close Lost" ile bitirin.'),
    ],
    data: [t('CRM opportunities and Sales Design jobs in T-ERP.', 'T-ERP\'deki CRM fırsatları ve Sales Design işleri.')],
  },
  '/sales-team': {
    title: t('Sales Team', 'Satış Ekibi'),
    purpose: t('The sales reps, the region each one covers, and the project number counter.', 'Satış temsilcileri, her birinin sorumlu olduğu bölge ve proje numarası sayacı.'),
    steps: [
      t('Assign a region to a rep from the table.', 'Tablodan bir temsilciye bölge atayın.'),
      t('"Invite to team" sends an email invitation to a new rep.', '"Invite to team" yeni temsilciye e-posta daveti gönderir.'),
      t('Set the next project number if the running number must change.', 'Sıradaki numara değişmesi gerekirse sonraki proje numarasını ayarlayın.'),
    ],
    data: [t('User accounts, regions and opportunities in T-ERP.', 'T-ERP\'deki kullanıcı hesapları, bölgeler ve fırsatlar.')],
  },
  '/sales-contacts': contactManager,
  '/marketing/contact-manager': contactManager,
  '/sales-inbox': websiteInbox,
  '/won-deals': {
    title: t('Won deals without a project', 'Projesi olmayan kazanılmış anlaşmalar'),
    purpose: t('Deals marked won whose project number is not on the Dashboard yet. Decide what each one is.', 'Kazanıldı olarak işaretlenen ama proje numarası henüz Dashboard\'da olmayan anlaşmalar. Her biri için karar verin.'),
    steps: [
      t('"Place" puts it on the Dashboard in the stage you choose.', '"Place" onu seçtiğiniz aşamada Dashboard\'a koyar.'),
      t('"Not a project" keeps it off the board. "Undo" forgets the decision.', '"Not a project" panodan uzak tutar. "Undo" kararı geri alır.'),
    ],
    data: [t('Won opportunities from the CRM compared with the projects on the Dashboard.', 'CRM\'deki kazanılmış fırsatlar, Dashboard\'daki projelerle karşılaştırılır.')],
  },

  '/marketing': {
    title: t('Sales & Marketing home', 'Satış ve Pazarlama ana sayfası'),
    purpose: t('Your Sales & Marketing start page with the latest notifications.', 'Son bildirimlerle Satış ve Pazarlama başlangıç sayfanız.'),
    steps: [t('Open a notification to go to its contact, deal or project.', 'Kişisine, anlaşmasına veya projesine gitmek için bir bildirimi açın.')],
    data: [t('Notifications and CRM records in T-ERP.', 'T-ERP\'deki bildirimler ve CRM kayıtları.')],
  },
  '/marketing/prospects': {
    title: t('Contacts', 'Kişiler'),
    purpose: t('Every company and person Marketing works with, from first contact until they become a potential or opportunity.', 'Pazarlamanın çalıştığı tüm firma ve kişiler: ilk temastan potansiyel veya fırsat olana kadar.'),
    steps: [
      t('Search and filter by classification, region, info level or quick queries.', 'Sınıfa, bölgeye, bilgi düzeyine veya hazır sorgulara göre arayın ve filtreleyin.'),
      t('Click a row to open the contact\'s full profile.', 'Kişinin tam profilini açmak için satıra tıklayın.'),
      t('Select rows to copy emails, download a mail-merge CSV, or send with a template.', 'E-postaları kopyalamak, mail-merge CSV indirmek veya şablonla göndermek için satırları seçin.'),
      t('"Import from Excel" brings in a list; "Export File" downloads the current view.', '"Import from Excel" liste içe aktarır; "Export File" mevcut görünümü indirir.'),
    ],
    data: [t('Contacts in T-ERP, added by hand, from Excel imports, campaign surveys and the website.', 'T-ERP\'deki kişiler: elle, Excel aktarımından, kampanya anketlerinden ve web sitesinden eklenir.')],
  },
  '/marketing/prospects/new': {
    title: t('New contact', 'Yeni kişi'),
    purpose: t('Capture a new contact step by step.', 'Yeni bir kişiyi adım adım kaydedin.'),
    steps: [
      t('Choose the lead type and tags, then fill in the company, the person and the project need.', 'Fırsat türünü ve etiketleri seçin, sonra firmayı, kişiyi ve proje ihtiyacını doldurun.'),
      t('Optionally attach evidence or a layout file, then check the preview and save.', 'İsterseniz kanıt veya yerleşim dosyası ekleyin, önizlemeyi kontrol edip kaydedin.'),
    ],
    data: [t('Saved to the contact list in T-ERP.', 'T-ERP\'deki kişi listesine kaydedilir.')],
  },
  '/marketing/prospects/[id]': {
    title: t('Contact profile', 'Kişi profili'),
    purpose: t('Everything about one contact: people, locations, project needs, emails, files and its path to an opportunity.', 'Bir kişiyle ilgili her şey: kişiler, lokasyonlar, proje ihtiyaçları, e-postalar, dosyalar ve fırsata giden süreci.'),
    steps: [
      t('Fill in the profile until "Profile Completeness" is full.', '"Profile Completeness" dolana kadar profili tamamlayın.'),
      t('Add people, locations and project needs; move it to Potential or Opportunity when it is ready.', 'Kişi, lokasyon ve proje ihtiyacı ekleyin; hazır olunca Potential veya Opportunity\'ye taşıyın.'),
      t('"Send email" uses your connected mailbox; every email is kept under "Emails & activity".', '"Send email" bağlı posta kutunuzu kullanır; tüm e-postalar "Emails & activity" altında saklanır.'),
      t('Archive, or delete to the Trash.', 'Arşivleyin veya silerek çöpe atın.'),
    ],
    data: [t('The contact record in T-ERP; emails go out through the mailbox you set in Settings.', 'T-ERP\'deki kişi kaydı; e-postalar Settings\'te ayarladığınız posta kutusundan gider.')],
  },
  '/marketing/prospects/trash': {
    title: t('Marketing Trash', 'Pazarlama Çöp Kutusu'),
    purpose: t('Deleted contacts. They are removed for good on the auto-delete date.', 'Silinen kişiler. Otomatik silme tarihinde kalıcı olarak kaldırılır.'),
    steps: [t('Restore what was deleted by mistake; "Delete forever" removes it now.', 'Yanlışlıkla silineni geri alın; "Delete forever" hemen kaldırır.')],
    data: [t('Deleted contacts in T-ERP.', 'T-ERP\'deki silinmiş kişiler.')],
  },
  '/marketing/opportunities': {
    title: t('Potentials', 'Potansiyeller'),
    purpose: t('Contacts with a real project need that are not an opportunity yet.', 'Gerçek bir proje ihtiyacı olan ama henüz fırsat olmayan kişiler.'),
    steps: [
      t('Filter by source or region; open a row to work on it.', 'Kaynağa veya bölgeye göre filtreleyin; üzerinde çalışmak için satırı açın.'),
      t('Assign an owner and a priority; turn it into an opportunity when the client is ready.', 'Sorumlu ve öncelik atayın; müşteri hazır olunca fırsata çevirin.'),
      t('"Export File" downloads the list.', '"Export File" listeyi indirir.'),
    ],
    data: [t('Project needs recorded on contacts in T-ERP.', 'T-ERP\'de kişilere kaydedilmiş proje ihtiyaçları.')],
  },
  '/marketing/import': {
    title: t('Import from Excel', 'Excel\'den içe aktarma'),
    purpose: t('Bring a contact list (fair, campaign, survey) into Contacts without creating duplicates.', 'Bir kişi listesini (fuar, kampanya, anket) çift kayıt oluşturmadan Kişiler\'e aktarın.'),
    steps: [
      t('Pick the event or campaign and choose one or more Excel / CSV files.', 'Etkinliği veya kampanyayı seçin, bir veya daha fazla Excel / CSV dosyası seçin.'),
      t('Check what each column means.', 'Her sütunun ne anlama geldiğini kontrol edin.'),
      t('In the match preview decide for each row: import as new, merge with the existing contact, or skip.', 'Eşleşme önizlemesinde her satır için karar verin: yeni olarak ekle, mevcut kişiyle birleştir veya atla.'),
    ],
    data: [t('Your file; matches are found against the existing contacts in T-ERP.', 'Sizin dosyanız; eşleşmeler T-ERP\'deki mevcut kişilerle bulunur.')],
  },
  '/marketing/campaigns': {
    title: t('Events & Campaigns', 'Etkinlikler ve Kampanyalar'),
    purpose: t('Fairs, events and campaigns, each with a public survey that collects new contacts.', 'Fuarlar, etkinlikler ve kampanyalar; her birinin yeni kişi toplayan herkese açık bir anketi vardır.'),
    steps: [
      t('"New Campaign" creates one; filter by status or type.', '"New Campaign" yeni bir tane oluşturur; duruma veya türe göre filtreleyin.'),
      t('Open a campaign to see its submissions and share its survey link.', 'Başvurularını görmek ve anket bağlantısını paylaşmak için kampanyayı açın.'),
    ],
    data: [t('Campaigns and survey submissions in T-ERP.', 'T-ERP\'deki kampanyalar ve anket başvuruları.')],
  },
  '/marketing/campaigns/new': campaignForm,
  '/marketing/campaigns/[id]/edit': campaignForm,
  '/marketing/campaigns/[id]': {
    title: t('Campaign', 'Kampanya'),
    purpose: t('One campaign: its survey link, the submissions and the contacts, needs and potentials it produced.', 'Tek bir kampanya: anket bağlantısı, başvurular ve ortaya çıkardığı kişiler, ihtiyaçlar ve potansiyeller.'),
    steps: [
      t('Share the public survey link or download its QR as PNG.', 'Herkese açık anket bağlantısını paylaşın veya QR kodunu PNG olarak indirin.'),
      t('Read the counts and the recent submissions; open one to review the contact.', 'Sayıları ve son başvuruları okuyun; kişiyi incelemek için birini açın.'),
      t('Make Active / Inactive, Close or Edit the campaign.', 'Kampanyayı aktif / pasif yapın, kapatın veya düzenleyin.'),
    ],
    data: [t('Survey submissions sent by visitors through the public survey page.', 'Ziyaretçilerin herkese açık anket sayfasından gönderdiği başvurular.')],
  },
  '/marketing/calendar': {
    title: t('Marketing Calendar', 'Pazarlama Takvimi'),
    purpose: t('Campaigns and social posts planned on one calendar.', 'Planlanan kampanyalar ve sosyal medya gönderileri tek takvimde.'),
    steps: [t('"New entry" adds an item; link it to a campaign if it belongs to one.', '"New entry" yeni kayıt ekler; bir kampanyaya aitse ona bağlayın.')],
    data: [t('Calendar entries, campaigns and social posts in T-ERP.', 'T-ERP\'deki takvim kayıtları, kampanyalar ve sosyal medya gönderileri.')],
  },
  '/marketing/email': {
    title: t('Email Campaigns', 'E-posta Kampanyaları'),
    purpose: t('Every email sent to contacts, campaign or one-to-one, with opens, clicks and unsubscribes.', 'Kişilere gönderilen tüm e-postalar (kampanya veya birebir); açılma, tıklama ve abonelikten çıkma bilgileriyle.'),
    steps: [
      t('"New Campaign" starts a mass email.', '"New Campaign" toplu e-posta başlatır.'),
      t('Filter by period, type and status to see what was delivered, opened or failed.', 'Neyin teslim edildiğini, açıldığını veya başarısız olduğunu görmek için döneme, türe ve duruma göre filtreleyin.'),
      t('Keep the suppression list up to date: addresses on it never receive mail.', 'Engel listesini güncel tutun: listedeki adreslere asla e-posta gitmez.'),
    ],
    data: [t('Sent through each user\'s mailbox set in Settings; opens and clicks are tracked by T-ERP.', 'Her kullanıcının Settings\'te ayarladığı posta kutusundan gönderilir; açılma ve tıklamaları T-ERP izler.')],
  },
  '/marketing/email/[id]': {
    title: t('Email campaign', 'E-posta kampanyası'),
    purpose: t('Write, schedule and follow one email campaign.', 'Tek bir e-posta kampanyasını yazın, zamanlayın ve takip edin.'),
    steps: [
      t('Pick a template, write the content and choose the recipients.', 'Şablon seçin, içeriği yazın ve alıcıları seçin.'),
      t('"Save draft" until it is ready; Pause or Resume while it sends.', 'Hazır olana kadar "Save draft"; gönderim sürerken Pause veya Resume.'),
    ],
    data: [t('Recipients come from Contacts; templates from Mail Templates.', 'Alıcılar Kişiler\'den, şablonlar Mail Templates\'ten gelir.')],
  },
  '/marketing/mail-templates': {
    title: t('Mail Templates', 'E-posta Şablonları'),
    purpose: t('Ready-made emails you can start from when writing to contacts.', 'Kişilere yazarken başlangıç olarak kullanabileceğiniz hazır e-postalar.'),
    steps: [t('"New Template": give it a name, a subject and the body; the preview shows the result.', '"New Template": ad, konu ve içerik girin; önizleme sonucu gösterir.')],
    data: [t('Templates are stored in T-ERP.', 'Şablonlar T-ERP\'de saklanır.')],
  },
  '/marketing/social': {
    title: t('Social Media', 'Sosyal Medya'),
    purpose: t('Your social accounts, their posts and how each post performed.', 'Sosyal medya hesaplarınız, gönderileri ve her gönderinin performansı.'),
    steps: [
      t('Connect a platform, or "Add manual account" for one that cannot connect.', 'Bir platform bağlayın veya bağlanamayan hesap için "Add manual account".'),
      t('"Sync now" pulls the latest followers and post results.', '"Sync now" son takipçi ve gönderi sonuçlarını çeker.'),
      t('"New post" plans or publishes a post; add results by hand for manual accounts.', '"New post" gönderi planlar veya yayınlar; manuel hesaplar için sonuçları elle girin.'),
    ],
    data: [t('The connected social platforms, plus numbers entered by hand.', 'Bağlı sosyal medya platformları ve elle girilen rakamlar.')],
  },
  '/marketing/website': {
    title: t('Website', 'Web Sitesi'),
    purpose: t('Manage the company website: projects, blog, work types, page headers, access codes and incoming messages.', 'Şirket web sitesini yönetin: projeler, blog, iş türleri, sayfa başlıkları, erişim kodları ve gelen mesajlar.'),
    steps: [
      t('Pick a tab: projects, blog, work types, inbox or access codes.', 'Bir sekme seçin: projeler, blog, iş türleri, gelen kutusu veya erişim kodları.'),
      t('Open a project or post to edit its text and images.', 'Metnini ve görsellerini düzenlemek için bir proje veya yazıyı açın.'),
      t('Access codes open private projects to the people you give them to.', 'Erişim kodları, gizli projeleri kodu verdiğiniz kişilere açar.'),
    ],
    data: [t('Website content is stored in T-ERP; images live in the ImageKit library.', 'Web sitesi içeriği T-ERP\'de saklanır; görseller ImageKit kütüphanesindedir.')],
  },
  '/marketing/website/projects/[id]': {
    title: t('Website project', 'Web sitesi projesi'),
    purpose: t('Edit one project as it appears on the website.', 'Bir projeyi web sitesinde göründüğü hâliyle düzenleyin.'),
    steps: [
      t('Write the text blocks and add images from the library or by uploading.', 'Metin bloklarını yazın; görselleri kütüphaneden ekleyin veya yükleyin.'),
      t('Set the region and the access codes if the project is private. "View on site" opens it.', 'Proje gizliyse bölgeyi ve erişim kodlarını ayarlayın. "View on site" onu açar.'),
    ],
    data: [t('Stored in T-ERP; images in ImageKit.', 'T-ERP\'de saklanır; görseller ImageKit\'te.')],
  },
  '/marketing/website/blog/[id]': {
    title: t('Blog post', 'Blog yazısı'),
    purpose: t('Write or edit a blog post for the website.', 'Web sitesi için blog yazısı yazın veya düzenleyin.'),
    steps: [t('Add blocks of text and images; "View on site" shows the published post.', 'Metin ve görsel blokları ekleyin; "View on site" yayınlanan yazıyı gösterir.')],
    data: [t('Stored in T-ERP; images in ImageKit.', 'T-ERP\'de saklanır; görseller ImageKit\'te.')],
  },
};
