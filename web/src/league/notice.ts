/**
 * The privacy notice. Turkish next to English, because players in Türkiye have to be able to
 * understand it. It only informs: it must not ask anyone to accept or to consent. A change of
 * meaning needs a new CONSENT_VERSION (rules.ts).
 * DRAFT: not reviewed by a lawyer.
 */
import { CONTACT, CONTROLLER } from './texts';
import type { Language, Text } from './texts';

export const NOTICE: Record<Language, Text> = {
  en: {
    title: 'Privacy notice of the league',
    parts: [
      {
        title: 'Who is responsible for the data?',
        text: `The controller is ${CONTROLLER}. For questions, requests or complaints: ${CONTACT}. Only the controller reads what is sent there.`,
      },
      {
        title: 'Which data, why, and on what legal basis?',
        items: [
          'To run the league and show the public ranking: an irreversible fingerprint of your Google account number, your nickname, the start and end of your games, your hints and moves (cell, digit, second), whether your nickname is hidden, and the sign-ins on your devices. Basis: the terms of participation, which are a contract with you (KVKK Article 5(2)(c), GDPR Article 6(1)(b)).',
          'To keep the ranking fair and the nicknames decent: your moves, whether a game looked copied and what was decided, reports of nicknames and who made them, whether you were removed, and the fingerprint of an account whose data was deleted during the season. Basis: the legitimate interest in a fair league (KVKK Article 5(2)(f), GDPR Article 6(1)(f)).',
          'To protect the server from too many requests: your IP address, for about a minute and without storing it. Basis: the legitimate interest in a server that works (the same articles).',
          'To be able to show what was agreed: when you accepted the texts or gave a consent, and the version. Basis: the legitimate interest in proof (the same articles).',
          'To answer you: what you write to the address above. Basis: the duty to answer requests about data (KVKK Article 5(2)(ç), GDPR Article 6(1)(c)), otherwise the legitimate interest in answering.',
          'Only if you separately agree, to measure how well the game’s AI models predict players: a copy of your games (puzzle, level, order, moves) under a random number instead of your nickname. Basis: your explicit consent (KVKK Article 5(1), GDPR Article 6(1)(a)).',
        ],
        after:
          'The data is collected automatically when you sign in with Google and while you play. Without the data in the first four points nobody can take part; the rest of the game works without it. When you sign in, Google also sends us details such as your e-mail address; these are not kept. We do not ask for your real name, phone number or location.',
      },
      {
        title: 'Your right to object',
        text: `You can object at any time to what rests on a legitimate interest, for reasons that come from your situation. Write to ${CONTACT}. You can also object to a result against you that comes from automated analysis: a program marks games that look copied, and they do not count until the controller has decided.`,
      },
      {
        title: 'Who sees it?',
        text: 'Everyone on the internet can see your nickname, the number of puzzles you solved, your number of hints and your time. The controller is the only person who sees your moves. The copy for model measurement does not hold your nickname, but someone who knows your times could recognize you in it. That is why it is never published. The data is not sold and not used for advertising. Authorities get data only where the law demands it.',
      },
      {
        title: 'Which companies are involved?',
        items: [
          'Cloudflare runs the server and the database for the controller. The database is in the European Union. The server itself runs in a Cloudflare data center near you, which can be in any country. Cloudflare also logs your IP address for a limited time, possibly in the United States.',
          'Google learns that you signed in to this game, and carries the messages to the address above; it may store them in the United States. We do not send it your nickname or your games.',
          'GitHub has the pages of the game on its servers, this one included. It logs the IP address of every visitor for security. It gets nothing from the league.',
        ],
      },
      {
        title: 'Data abroad and its risks',
        text: 'If you are in Türkiye, your data is processed abroad. If you are in the EU, a part of it may be processed outside the EU, for example in the United States; for that, Cloudflare’s data processing agreement relies on the EU-US Data Privacy Framework and the EU’s standard contractual clauses, and you can ask us for a copy. The controller may also access the data from Türkiye. The risks: when this text was written, the Turkish Personal Data Protection Board had not declared that any country offers adequate protection; foreign authorities may seek access under their own laws, and enforcing your rights in another country may be harder. For players in Türkiye the transfer rests on the contract with them, because the league has no server in Türkiye (KVKK Article 9(6)(b)).',
      },
      {
        title: 'For how long?',
        items: [
          'Your moves: 7 days after the week closes. Those of a game that is being checked or was turned down, and all of them if you were removed: 30 days after the season ends, so that you can object.',
          'Everything else of the league: 30 days after the season ends, or when you leave. This also holds if you were removed. If you join the next season in that time, you go on with the same nickname.',
          'If you leave during a season, or your data is deleted after you were removed: the fingerprint of your account, until the season ends, so that the same account does not play the same puzzles twice.',
          'The temporary codes of a sign-in: valid for 10 minutes, deleted by the next day.',
          'The copy for model measurement: 30 days after the season ends. If you take back your consent or leave, it is deleted from the server at once and used for no new measurement. A copy that the controller has downloaded to their own computer is deleted there within 30 days of the download, and never later than on the server.',
          'Messages to the address above: at most one year after the matter is closed.',
        ],
        after:
          'Data whose time is up is deleted once a day. Deleted data stays in Cloudflare’s backup for up to 7 more days.',
      },
      {
        title: 'Your rights',
        text: 'You can see, download and delete your data yourself on the page “Your league data”; you can sign in for that even if you were removed. You can also ask to:',
        items: [
          'learn whether and why your data is processed and who received it,',
          'have it corrected or erased, or its processing restricted, and have those who received it told,',
          'get a portable copy,',
          'be compensated for damage caused by unlawful processing.',
        ],
        after:
          'These rights come from KVKK Article 11 and GDPR Articles 15 to 22. You get an answer free of charge within 30 days. If you are not satisfied, you can complain to the Personal Data Protection Board in Türkiye, or to the data protection authority of the EU country you live in.',
      },
      {
        title: 'If you change your mind',
        text: 'You can leave the league at any time. You can also take back only the consent for the models and stay in the league; what was done before stays lawful. We cannot take back screenshots that others took of the ranking, or published overall results that show no single person.',
      },
      {
        title: 'What stays in your browser',
        text: 'Your browser keeps your sign-in until you sign out, so that you can come back to your games and your data. It also keeps the games you played until you delete them there, even after you leave. The league sets no advertising or tracking cookies.',
      },
    ],
  },
  tr: {
    title: 'Yarışmanın aydınlatma metni',
    parts: [
      {
        title: 'Verilerden kim sorumlu?',
        text: `Veri sorumlusu: ${CONTROLLER}. Sorun, isteğin ya da şikâyetin için: ${CONTACT}. Oraya yazılanları yalnız veri sorumlusu okur.`,
      },
      {
        title: 'Hangi veri, neden, hangi hukuki sebeple?',
        items: [
          'Yarışmayı yürütmek ve herkese açık sıralamayı göstermek için: Google hesap numaranın geri çevrilemeyen özeti, nickin, oyunlarının başlama ve bitiş anı, ipuçların ve hamlelerin (hücre, rakam, saniye), nickinin gizli olup olmadığı, cihazlarındaki girişler. Hukuki sebep: seninle yapılan bir sözleşme olan katılım koşulları (KVKK madde 5/2-c, GDPR madde 6/1-b).',
          'Sıralamayı adil, nickleri düzgün tutmak için: hamlelerin, bir oyunun kopyalanmış görünüp görünmediği ve verilen karar, nick bildirimleri ve kimin bildirdiği, yarışmadan çıkarılıp çıkarılmadığın, verileri sezon içinde silinen hesabın özeti. Hukuki sebep: yarışmanın adil yürümesindeki meşru menfaat (KVKK madde 5/2-f, GDPR madde 6/1-f).',
          'Sunucuyu aşırı istekten korumak için: IP adresin, yaklaşık bir dakika ve kaydedilmeden. Hukuki sebep: sunucunun çalışmasındaki meşru menfaat (aynı maddeler).',
          'Neyin kabul edildiğini gösterebilmek için: metinleri ne zaman kabul ettiğin ya da ne zaman rıza verdiğin ve metinlerin sürümü. Hukuki sebep: ispat edebilmekteki meşru menfaat (aynı maddeler).',
          'Sana cevap verebilmek için: yukarıdaki adrese yazdıkların. Hukuki sebep: veriyle ilgili başvurulara cevap verme yükümlülüğü (KVKK madde 5/2-ç, GDPR madde 6/1-c), diğer mesajlarda sana cevap verebilmekteki meşru menfaat.',
          'Yalnız ayrıca açık rıza verirsen, oyunun yapay zekâ modellerinin oyuncuları ne kadar iyi tahmin ettiğini ölçmek için: oyunlarının (bulmaca, seviye, sıra, hamleler) nickin yerine rastgele bir numara taşıyan kopyası. Hukuki sebep: açık rızan (KVKK madde 5/1, GDPR madde 6/1-a).',
        ],
        after:
          'Veriler Google ile girişinde ve sen oynarken otomatik toplanır. İlk dört maddedeki veriler olmadan yarışmaya katılmak mümkün değildir; oyunun geri kalanı onlarsız çalışır. Google girişte bize e-posta adresin gibi bilgiler de gönderir; bunlar saklanmaz. Gerçek adını, telefonunu ve konumunu istemiyoruz.',
      },
      {
        title: 'İtiraz hakkın',
        text: `Meşru menfaate dayanan işlemeye, kendi durumundan doğan sebeplerle istediğin an itiraz edebilirsin. ${CONTACT} adresine yaz. Otomatik analizle aleyhine çıkan bir sonuca da itiraz edebilirsin: program kopyalanmış görünen oyunları işaretler ve veri sorumlusu karar verene kadar bu oyunlar sayılmaz.`,
      },
      {
        title: 'Kim görür?',
        text: 'Nickini, çözdüğün bulmaca sayısını, ipucu sayını ve süreni internette herkes görür. Hamlelerini gören tek kişi veri sorumlusudur. Model ölçümü için ayrılan kopyada nickin yoktur, ama sürelerini bilen biri o kopyada seni tanıyabilir. Bu yüzden o kopya hiç yayımlanmaz. Veriler satılmaz, reklam için kullanılmaz. Resmî makamlara yalnız kanunun zorunlu kıldığı durumda veri verilir.',
      },
      {
        title: 'Hangi şirketler var?',
        items: [
          'Cloudflare, sunucuyu ve veritabanını veri sorumlusu için çalıştırır. Veritabanı Avrupa Birliği’ndedir. Sunucunun kendisi sana yakın bir Cloudflare veri merkezinde çalışır; bu, herhangi bir ülkede olabilir. Cloudflare ayrıca IP adresini sınırlı bir süre, belki ABD’de, kaydeder.',
          'Google, bu oyuna giriş yaptığını öğrenir ve yukarıdaki adrese yazılanları taşır; bunları ABD’de saklayabilir. Nickini ve oyunlarını ona göndermeyiz.',
          'GitHub, bu sayfa dahil oyunun sayfalarını kendi sunucularında tutar. Güvenlik için her ziyaretçinin IP adresini kaydeder. Yarışmadan ona hiçbir şey gitmez.',
        ],
      },
      {
        title: 'Yurt dışına aktarım ve riskleri',
        text: 'Türkiye’deysen verin yurt dışında işlenir. AB’deysen bir bölümü AB dışında, örneğin ABD’de işlenebilir; bunun için Cloudflare’in veri işleme sözleşmesi AB-ABD Veri Gizliliği Çerçevesi’ne ve AB’nin standart sözleşme maddelerine dayanır, bizden bir kopyasını isteyebilirsin. Veri sorumlusu verilere Türkiye’den de erişebilir. Riskler: bu metin yazılırken Kişisel Verileri Koruma Kurulu hiçbir ülke için yeterlilik kararı vermemişti; yabancı makamlar kendi hukuklarına göre verilere erişmek isteyebilir, haklarını başka bir ülkede aramak daha zor olabilir. Türkiye’deki oyuncular için aktarım onlarla yapılan sözleşmeye dayanır, çünkü yarışmanın Türkiye’de sunucusu yoktur (KVKK madde 9/6-b).',
      },
      {
        title: 'Ne kadar süre?',
        items: [
          'Hamlelerin: hafta kapandıktan 7 gün sonrasına kadar. İncelenen ya da geçersiz sayılan bir oyunun hamleleri ve yarışmadan çıkarıldıysan bütün hamlelerin: itiraz edebilmen için sezon bittikten 30 gün sonrasına kadar.',
          'Yarışmanın diğer bütün verileri: sezon bittikten 30 gün sonrasına kadar; ayrılırsan o an silinir. Yarışmadan çıkarıldıysan da böyledir. Bu sürede yeni sezona katılırsan aynı nickle devam edersin.',
          'Sezon sırasında ayrılırsan ya da çıkarıldıktan sonra verilerin silinirse: hesabının özeti, aynı hesapla aynı bulmacalar iki kez oynanmasın diye sezon bitene kadar.',
          'Girişin geçici kodları: 10 dakika geçerlidir, en geç ertesi gün silinir.',
          'Model ölçümü için ayrılan kopya: sezon bittikten 30 gün sonrasına kadar. Rızanı geri alırsan ya da ayrılırsan sunucudan hemen silinir ve yeni bir ölçümde kullanılmaz. Veri sorumlusunun kendi bilgisayarına indirdiği bir kopya, indirildikten sonra 30 gün içinde ve en geç sunucudakiyle birlikte oradan silinir.',
          'Yukarıdaki adrese yazdıkların: konu kapandıktan sonra en çok bir yıl.',
        ],
        after:
          'Süresi dolan veriler günde bir kez silinir. Silinen veri Cloudflare’in yedeğinde en çok 7 gün daha kalır.',
      },
      {
        title: 'Hakların',
        text: 'Verini “Your league data” sayfasında kendin görebilir, indirebilir ve silebilirsin; yarışmadan çıkarılmış olsan da bunun için giriş yapabilirsin. Ayrıca şunları isteyebilirsin:',
        items: [
          'verinin işlenip işlenmediğini, neden işlendiğini ve kimlere aktarıldığını öğrenmek,',
          'düzeltilmesini, silinmesini ya da işlemenin kısıtlanmasını ve bunun veriyi alanlara bildirilmesini istemek,',
          'taşınabilir bir kopya almak,',
          'hukuka aykırı işlemeden doğan zararının giderilmesini istemek.',
        ],
        after:
          'Bu haklar KVKK madde 11’den ve GDPR madde 15-22’den gelir. Başvuruna en geç 30 gün içinde ücretsiz cevap verilir. Memnun kalmazsan Türkiye’de Kişisel Verileri Koruma Kurulu’na, AB’de yaşadığın ülkenin veri koruma kurumuna şikâyet edebilirsin.',
      },
      {
        title: 'Vazgeçersen',
        text: 'Yarışmadan istediğin an ayrılabilirsin. Yalnız model rızanı geri alıp yarışmaya devam da edebilirsin; o ana kadar yapılan işlemler hukuka uygun kalır. Başkalarının sıralamadan aldığı ekran görüntülerini ve kimseyi tek tek göstermeyen, yayımlanmış toplu sonuçları geri alamayız.',
      },
      {
        title: 'Tarayıcında ne kalır?',
        text: 'Tarayıcın, oyunlarına ve verine dönebilmen için sen çıkış yapana kadar girişini saklar. Oynadığın oyunları da sen oradan silene kadar, yarışmadan ayrılsan bile tutar. Yarışma reklam ya da izleme çerezi kullanmaz.',
      },
    ],
  },
};
