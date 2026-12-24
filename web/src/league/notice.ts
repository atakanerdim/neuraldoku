/**
 * The privacy notice and the boxes to agree to. Turkish next to English, because players in
 * Türkiye have to be able to understand what they agree to. A change of meaning needs a new
 * CONSENT_VERSION (rules.ts).
 * DRAFT: not reviewed by a lawyer.
 */
import type { NEEDED } from './rules';

export type Language = 'en' | 'tr';

type Part = { title: string; text?: string; items?: string[]; after?: string };
export type Box = (typeof NEEDED)[number] | 'models';
type Notice = {
  title: string;
  parts: Part[];
  needed: string;
  optional: string;
  boxes: Record<Box, string>;
  missing: string;
  signIn: string;
  agree: string;
  noGmail: string;
};

/** Set in the build (vite.config.ts insists), so that the code names nobody. */
const CONTROLLER = import.meta.env.VITE_LEAGUE_CONTROLLER;
const CONTACT = import.meta.env.VITE_LEAGUE_CONTACT;

export const NOTICE: Record<Language, Notice> = {
  en: {
    title: 'Privacy notice of the league',
    parts: [
      {
        title: 'Who collects the data?',
        text: `The controller is ${CONTROLLER}. For questions, requests or complaints: ${CONTACT}.`,
      },
      {
        title: 'What data?',
        items: [
          'The nickname you choose. If someone reports it: who reported it, and whether it was hidden',
          'An irreversible fingerprint of your Google account number',
          'When your league games start and end, the hints you open and your moves (cell, digit, second)',
          'Whether a game looked copied from a solving program, and whether it was allowed or turned down',
          'For each device you sign in on: an irreversible fingerprint of its sign-in, and when that ends',
          'When you gave each consent, and the version of this text',
        ],
        after:
          'When you sign in, Google also sends us details such as your e-mail address; these are not kept. We do not ask for your real name, phone number or location. Your browser keeps the sign-in until you sign out.',
      },
      {
        title: 'Why?',
        items: [
          'League: to recognise you, to work out the ranking, to publish the result and to check for cheating. A program marks games that look copied. They count only if the controller lets them; the controller can also turn down other games.',
          'Only if you separately agree, model measurement: to measure how well the game’s AI models predict players.',
        ],
      },
      {
        title: 'Legal basis and how it is collected',
        text: 'The data is collected automatically when you sign in and while you play. The legal basis is your explicit consent (KVKK Article 5(1), GDPR Article 6(1)(a)). If you leave before the season ends, your account’s fingerprint stays until the end of the season. The basis for this is the legitimate interest in preventing the same puzzles from being played a second time (KVKK Article 5(2)(f), GDPR Article 6(1)(f)).',
      },
      {
        title: 'Who sees it?',
        text: 'Everyone on the internet can see your nickname, the number of puzzles you solved, your number of hints and your time. Only the controller sees your moves. The copy for model measurement does not hold your nickname, but someone who knows your times could recognise you in it. That is why it is never published. The data is not sold and not used for advertising.',
      },
      {
        title: 'Which companies are involved?',
        items: [
          'Cloudflare: the server and the database. The database is in the European Union. Cloudflare also processes your IP address when you connect and keeps it in its own logs for a limited time; those logs may also be processed in the United States. The game does not store your IP address.',
          'Google: because you sign in with it, it learns that you signed in to this game. We do not send it your nickname or your games.',
          'GitHub: the pages of the game, this one included, are on its servers. It logs the IP address of every visitor for security. It gets nothing from the league.',
        ],
      },
      {
        title: 'Risks when data leaves your country',
        text: 'If you are in Türkiye, your data is processed abroad; if you are in the EU, a part of it may be processed outside the EU. The Turkish Personal Data Protection Board has not yet declared that any country offers adequate protection. Foreign authorities may seek access to the data under their own laws. Enforcing your rights in another country may be harder.',
      },
      {
        title: 'For how long?',
        items: [
          'Your moves: deleted 7 days after the week closes.',
          'Everything else in the list above: deleted 30 days after the season ends. Until then you can sign in, download your data and delete it. If a new season opens in that time and you agree, you go on with the same nickname.',
          'The temporary codes of a sign-in: valid for 10 minutes, deleted by the next day.',
          'If you agreed to model measurement, a copy of your moves stays on the server under a random number instead of your nickname. It is deleted 30 days after the season ends as well. To measure, the controller loads it onto their own computer and deletes it there within 30 days, and never later than on the server.',
          'Deleted data stays in Cloudflare’s backup for up to 7 more days.',
        ],
      },
      {
        title: 'Your rights',
        text: 'You can download and delete your data yourself on the League page. You can also ask to:',
        items: [
          'learn whether your data is processed and who received it,',
          'have it corrected or erased, or its processing restricted,',
          'get a portable copy,',
          'object to processing based on legitimate interest and to a result against you that comes from automated analysis,',
          'be compensated for damage.',
        ],
        after:
          'These rights come from KVKK Article 11 and GDPR Articles 15 to 22. You can use all of them, whichever country you are in. You get an answer free of charge within 30 days. If you are not satisfied, you can complain to the Personal Data Protection Board in Türkiye, or to the data protection authority of the EU country you live in.',
      },
      {
        title: 'If you change your mind',
        text: 'You can withdraw consent at any time; what was done before stays lawful. If you withdraw the league consent, your nickname and results are deleted at once, you leave the ranking, and you cannot join this season again with the same account. If you withdraw only the model consent, you stay in the league. In both cases the copy for model measurement is deleted from the server at once and from the controller’s computer within 30 days. We cannot take back screenshots that others took of the ranking, or published overall results that show no single person.',
      },
      {
        title: 'If you do not join',
        text: 'The rest of the game works exactly as before.',
      },
    ],
    needed: 'Needed to join',
    optional: 'Optional, you can play without it',
    boxes: {
      adult: 'I am 18 or older.',
      notice: 'I have read the privacy notice.',
      league:
        'I give my explicit consent to the processing of my account’s fingerprint, nickname, game times, number of hints and moves for the league ranking and the cheating check.',
      public:
        'I give my explicit consent to my nickname and results being published on the internet for everyone to see.',
      abroad:
        'I have read the risks. I give my explicit consent to my data being processed on servers abroad of the companies named above.',
      models:
        'I give my explicit consent to a copy of my league moves being kept without my nickname until 30 days after the season ends, and being used to measure the game’s AI models. Reports publish only overall results that show no single person.',
    },
    missing: 'To join, tick the first five boxes. The last one is up to you.',
    signIn: 'Sign in with Google',
    agree: 'Agree and play this season',
    noGmail: 'No Gmail? You can open a free Google Account with your own e-mail address.',
  },
  tr: {
    title: 'Yarışmanın aydınlatma metni',
    parts: [
      {
        title: 'Kim topluyor?',
        text: `Veri sorumlusu: ${CONTROLLER}. Sorun, isteğin ya da şikâyetin için: ${CONTACT}.`,
      },
      {
        title: 'Hangi veriler?',
        items: [
          'Seçtiğin nick. Biri onu bildirirse kimin bildirdiği ve nickin gizlenip gizlenmediği',
          'Google hesap numaranın geri çevrilemeyen özeti',
          'Yarışma oyunlarının başlama ve bitiş anı, açtığın ipuçları ve hamlelerin (hücre, rakam, saniye)',
          'Bir oyunun çözücü programdan kopyalanmış görünüp görünmediği, kabul mü ret mi edildiği',
          'Giriş yaptığın her cihaz için girişin geri çevrilemeyen özeti ve ne zaman biteceği',
          'Verdiğin onayların zamanı ve metnin sürümü',
        ],
        after:
          'Google girişte bize e-posta adresin gibi bilgiler de gönderir; bunlar saklanmaz. Gerçek adını, telefonunu ve konumunu istemiyoruz. Tarayıcın, sen çıkış yapana kadar girişini saklar.',
      },
      {
        title: 'Neden?',
        items: [
          'Yarışma: seni tanımak, sıralamayı hesaplamak, sonucu yayımlamak ve hileyi kontrol etmek. Kopyalanmış görünen oyunları bir program işaretler. Bunlar ancak veri sorumlusu kabul ederse sayılır; veri sorumlusu başka oyunları da geri çevirebilir.',
          'Yalnız ayrıca izin verirsen, model ölçümü: oyunun yapay zekâ modellerinin oyuncuları ne kadar iyi tahmin ettiğini ölçmek.',
        ],
      },
      {
        title: 'Hukuki sebep ve toplama yolu',
        text: 'Veriler girişte ve sen oynarken otomatik toplanır. Hukuki sebep açık rızandır (KVKK madde 5/1, GDPR madde 6/1-a). Sezon bitmeden ayrılırsan hesap özetin sezon sonuna kadar kalır. Bunun sebebi, aynı bulmacaların ikinci kez oynanmasını önlemekteki meşru menfaattir (KVKK madde 5/2-f, GDPR madde 6/1-f).',
      },
      {
        title: 'Kim görür?',
        text: 'Nickini, çözdüğün bulmaca sayısını, ipucu sayını ve süreni internette herkes görür. Hamlelerini yalnız veri sorumlusu görür. Model ölçümü için ayrılan kopyada nickin yoktur, ama sürelerini bilen biri seni onda tanıyabilir. Bu yüzden o kopya hiç yayımlanmaz. Veriler satılmaz, reklam için kullanılmaz.',
      },
      {
        title: 'Kimler aracılık eder?',
        items: [
          'Cloudflare: sunucu ve veritabanı. Veritabanı Avrupa Birliği’ndedir. Cloudflare bağlantı sırasında IP adresini de işler ve kendi kayıtlarında sınırlı süre tutar; bu kayıtlar ABD’de de işlenebilir. Oyun IP adresini kaydetmez.',
          'Google: giriş yaptığın için bu oyuna girdiğini öğrenir. Nickini ve oyunlarını ona göndermeyiz.',
          'GitHub: bu sayfa dahil oyunun sayfaları onun sunucularındadır. Güvenlik için her ziyaretçinin IP adresini kaydeder. Yarışmadan ona hiçbir şey gitmez.',
        ],
      },
      {
        title: 'Verinin ülke dışına çıkmasının riskleri',
        text: 'Türkiye’deysen verin yurt dışında, AB’deysen bir bölümü AB dışında işlenebilir. Kişisel Verileri Koruma Kurulu henüz hiçbir ülke için “yeterli koruma var” kararı vermedi. Yabancı makamlar kendi hukuklarına göre verilere erişmek isteyebilir. Haklarını başka bir ülkede aramak daha zor olabilir.',
      },
      {
        title: 'Ne kadar süre?',
        items: [
          'Hamlelerin: hafta kapandıktan 7 gün sonra silinir.',
          'Yukarıdaki listede yazan diğer her şey: sezon bittikten 30 gün sonra silinir. O güne kadar giriş yapabilir, verini indirebilir ve silebilirsin. Bu sürede yeni sezon açılır ve kabul edersen aynı nickle devam edersin.',
          'Girişin geçici kodları: 10 dakika geçerlidir, en geç ertesi gün silinir.',
          'Model ölçümüne izin verdiysen hamlelerinin bir kopyası, nickin yerine rastgele bir numarayla sunucuda kalır. O da sezon bittikten 30 gün sonra silinir. Veri sorumlusu ölçüm için kopyayı kendi bilgisayarına indirir ve oradan 30 gün içinde, en geç sunucudakiyle birlikte siler.',
          'Silinen veri Cloudflare’in yedeğinde en çok 7 gün daha kalır.',
        ],
      },
      {
        title: 'Hakların',
        text: 'Verini League sayfasından kendin indirebilir ve silebilirsin. Ayrıca şunları isteyebilirsin:',
        items: [
          'verinin işlenip işlenmediğini ve kimlere aktarıldığını öğrenmek,',
          'düzeltilmesini, silinmesini ya da işlemenin kısıtlanmasını istemek,',
          'taşınabilir bir kopya almak,',
          'meşru menfaate dayanan işlemeye ve otomatik analizle aleyhine çıkan sonuca itiraz etmek,',
          'zararının giderilmesini istemek.',
        ],
        after:
          'Bu haklar KVKK madde 11’den ve GDPR madde 15-22’den gelir. Hangi ülkede olursan ol hepsini kullanabilirsin. Başvuruna en geç 30 gün içinde ücretsiz cevap verilir. Memnun kalmazsan Türkiye’de Kişisel Verileri Koruma Kurulu’na, AB’de yaşadığın ülkenin veri koruma kurumuna şikâyet edebilirsin.',
      },
      {
        title: 'Vazgeçersen',
        text: 'İznini istediğin an geri alabilirsin; o ana kadar yapılan işlem geçerli kalır. Yarışma iznini geri alınca nickin ve sonuçların hemen silinir, sıralamadan çıkarsın ve aynı hesapla bu sezona yeniden katılamazsın. Yalnız model iznini geri alınca yarışmaya devam edersin. İki durumda da model ölçümü için ayrılan kopya sunucudan hemen, veri sorumlusunun bilgisayarından 30 gün içinde silinir. Başkalarının sıralamadan aldığı ekran görüntülerini ve kimseyi tek tek göstermeyen, yayımlanmış toplu sonuçları geri alamayız.',
      },
      {
        title: 'Katılmazsan',
        text: 'Oyunun geri kalanını aynı şekilde oynarsın.',
      },
    ],
    needed: 'Yarışmak için gerekli',
    optional: 'İsteğe bağlı, işaretlemesen de yarışırsın',
    boxes: {
      adult: '18 yaşında ya da daha büyüğüm.',
      notice: 'Aydınlatma metnini okudum.',
      league:
        'Hesap özetimin, nickimin, oyun sürelerimin, ipucu sayımın ve hamlelerimin yarışma sıralaması ve hile kontrolü için işlenmesine açık rıza veriyorum.',
      public:
        'Nickimin ve sonuçlarımın internette herkese açık yayımlanmasına açık rıza veriyorum.',
      abroad:
        'Riskleri okudum. Verilerimin yukarıda yazan şirketlerin yurt dışındaki sunucularında işlenmesine açık rıza veriyorum.',
      models:
        'Yarışmadaki hamlelerimin bir kopyasının, nickim olmadan, sezon bittikten 30 gün sonrasına kadar tutulmasına ve oyunun yapay zekâ modellerini ölçmek için kullanılmasına açık rıza veriyorum. Raporlarda yalnız kimseyi tek tek göstermeyen toplu sonuçlar yayımlanır.',
    },
    missing: 'Katılmak için ilk beş kutuyu işaretle. Sonuncusu sana kalmış.',
    signIn: 'Google ile giriş',
    agree: 'Kabul et ve bu sezonu oyna',
    noGmail: 'Gmail’in yoksa kendi e-posta adresinle ücretsiz bir Google hesabı açabilirsin.',
  },
};
