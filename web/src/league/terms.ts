/**
 * The terms of participation. Turkish next to English, because players in Türkiye have to be able
 * to understand what they accept. A change of meaning needs a new CONSENT_VERSION (rules.ts).
 * DRAFT: not reviewed by a lawyer.
 */
import { CONTACT, CONTROLLER } from './texts';
import type { Language, Text } from './texts';

export const TERMS: Record<Language, Text> = {
  en: {
    title: 'Terms of participation',
    parts: [
      {
        title: 'What the league is',
        text: `The league is a free sudoku competition. ${CONTROLLER} (“the organizer”) runs it alone, as a private person, and earns nothing from it. There is no fee and no prize. Three new puzzles come each week, the same for everyone. You have one try per puzzle, the clock does not stop, and after three hours the game is over. Whoever solves more is ahead; then fewer hints count, then less time. A season lasts four weeks, and then the next one begins. For each season you accept the terms again.`,
      },
      {
        title: 'Who can join',
        items: [
          'You are 18 or older.',
          'You sign in with your own account, not with someone else’s.',
          'You are responsible for your own device, internet connection and Google Account.',
        ],
      },
      {
        title: 'Fair play',
        text: 'You solve the puzzles alone: no solving program, no artificial intelligence, no help from others. The hints in the game are allowed and count in the ranking. You do not interfere with the server or with other players’ games.',
      },
      {
        title: 'Your nickname',
        text: 'It must not insult or threaten anyone, break the law, pretend to be someone else or infringe anyone’s rights. Do not use your real name. You are responsible for the nickname you choose.',
      },
      {
        title: 'What everyone can see',
        text: 'Your nickname, the number of puzzles you solved, your hints and your time are public on the internet until 30 days after the season. The league consists of this public ranking. If you do not want that, do not join; the rest of the game works without the league.',
      },
      {
        title: 'Checks and decisions',
        items: [
          'A program marks games that look copied. They do not count until the organizer has decided.',
          'The organizer can turn down games that break these rules and hide nicknames that break them.',
          'The organizer can remove players who break the rules seriously or repeatedly, or who are under 18. Their results are then no longer shown, and they cannot play in that season again. Their data stays until 30 days after the season, so that they can object; they can delete it themselves at any time. If it is certain that a player is under 18, the organizer deletes it at once.',
        ],
        after: `If you think a decision is wrong, write to ${CONTACT} with your nickname, until 14 days after the season ends, or within 14 days of the decision if it came later. The organizer looks again and tells you the reason. Anyone, authorities included, can report a nickname or a game to the same address, in English or Turkish.`,
      },
      {
        title: 'No promise that everything works',
        text: 'The league is offered as it is. It can contain errors, be out of reach, pause or end early, and results can be lost. While the league runs, the organizer ranks your valid results by these rules, but you cannot demand that it goes on.',
      },
      {
        title: 'Who is responsible for what',
        items: [
          'You are responsible for what you do in the league: if you break these rules through your own fault and damage comes of it, you answer for that damage.',
          'The organizer is not liable for damage caused by their own slight negligence.',
          'The organizer is not liable for failures they did not cause, for example of your device, your connection, Google, Cloudflare or GitHub.',
        ],
        after:
          'These limits do not apply to intent, gross negligence, harm to life, body or health, your data protection rights, or any other liability that the law does not allow to be excluded.',
      },
      {
        title: 'Leaving',
        text: 'You can leave at any time, without a reason, on the page “Your league data”. Your nickname and results are then deleted from the server, and the same account cannot join that season again.',
      },
      {
        title: 'If something changes',
        text: 'If these terms change, you are asked again. Until you accept, you cannot start new league games. If one sentence of these terms is not valid, the others still are. The rights that the law of your country gives you in any case stay as they are.',
      },
    ],
  },
  tr: {
    title: 'Katılım koşulları',
    parts: [
      {
        title: 'Yarışma nedir?',
        text: `Bu, ücretsiz bir sudoku yarışmasıdır. ${CONTROLLER} (“düzenleyen”) onu özel kişi olarak, tek başına ve para kazanmadan yürütür. Katılım ücreti de ödül de yoktur. Her hafta herkes için aynı olan üç yeni bulmaca gelir. Her bulmaca için bir hakkın vardır, süre durmaz ve üç saat sonra oyun biter. Daha çok çözen öne geçer; eşitlikte önce az ipucu, sonra kısa süre sayılır. Bir sezon dört hafta sürer, ardından yenisi başlar. Her sezon için koşulları yeniden kabul edersin.`,
      },
      {
        title: 'Kimler katılabilir?',
        items: [
          '18 yaşında ya da daha büyüksün.',
          'Başkasının hesabıyla değil, kendi hesabınla giriş yaparsın.',
          'Cihazından, internet bağlantından ve Google hesabından sen sorumlusun.',
        ],
      },
      {
        title: 'Dürüst oyun',
        text: 'Bulmacaları tek başına çözersin: çözücü program, yapay zekâ ya da başkasının yardımı yok. Oyundaki ipuçları serbesttir ve sıralamada sayılır. Sunucuya ve başkalarının oyunlarına müdahale etmezsin.',
      },
      {
        title: 'Nickin',
        text: 'Nickin kimseye hakaret ya da tehdit içeremez, kanuna aykırı olamaz, başkasını taklit edemez, kimsenin hakkını çiğneyemez. Gerçek adını kullanma. Seçtiğin nickten sen sorumlusun.',
      },
      {
        title: 'Herkes neyi görür?',
        text: 'Nickin, çözdüğün bulmaca sayısı, ipucu sayın ve süren, sezon bittikten 30 gün sonrasına kadar internette herkese açıktır. Yarışma bu herkese açık sıralamadan oluşur. Bunu istemiyorsan katılma; oyunun geri kalanı yarışma olmadan da çalışır.',
      },
      {
        title: 'Denetim ve kararlar',
        items: [
          'Kopyalanmış görünen oyunları bir program işaretler. Düzenleyen karar verene kadar bu oyunlar sayılmaz.',
          'Düzenleyen, bu kurallara uymayan oyunları geçersiz sayabilir ve uymayan nickleri gizleyebilir.',
          'Düzenleyen, kuralları ağır biçimde ya da tekrar tekrar bozan veya 18 yaşından küçük olan oyuncuları yarışmadan çıkarabilir. Çıkarılan oyuncunun sonuçları artık gösterilmez ve o sezonda bir daha oynayamaz. İtiraz edebilmesi için verileri sezon bittikten 30 gün sonrasına kadar durur; istediği an kendisi de silebilir. 18 yaşından küçük olduğu kesinse düzenleyen verileri hemen siler.',
        ],
        after: `Bir kararın yanlış olduğunu düşünüyorsan sezon bittikten 14 gün sonrasına kadar, karar daha sonra verildiyse karardan sonraki 14 gün içinde, nickinle birlikte ${CONTACT} adresine yaz. Düzenleyen yeniden bakar ve sana sebebini bildirir. Makamlar dahil herkes, bir nicki ya da oyunu aynı adrese Türkçe ya da İngilizce bildirebilir.`,
      },
      {
        title: 'Her şeyin çalışacağına söz yok',
        text: 'Yarışma olduğu gibi sunulur. Hata içerebilir, erişilemeyebilir, ara verebilir ya da erken bitebilir; sonuçlar kaybolabilir. Yarışma sürdükçe düzenleyen, geçerli sonuçlarını bu kurallara göre sıralar, ama yarışmanın sürmesini talep edemezsin.',
      },
      {
        title: 'Kim neden sorumlu?',
        items: [
          'Yarışmada yaptıklarından sen sorumlusun: bu kuralları kendi kusurunla bozarsan ve bundan zarar doğarsa, o zarardan sen sorumlu olursun.',
          'Düzenleyen, hafif kusurundan doğan zararlardan sorumlu değildir.',
          'Düzenleyen, kendisinin yol açmadığı arızalardan sorumlu değildir: örneğin cihazındaki, bağlantındaki, Google’daki, Cloudflare’deki ya da GitHub’daki arızalar.',
        ],
        after:
          'Bu sınırlar kast, ağır kusur, cana, bedene ya da sağlığa gelen zarar, kişisel verilerinin korunmasına ilişkin hakların ve kanunun kaldırılmasına izin vermediği diğer sorumluluklar için geçerli değildir.',
      },
      {
        title: 'Ayrılmak',
        text: '“Your league data” sayfasından istediğin an, sebep göstermeden ayrılabilirsin. O zaman nickin ve sonuçların sunucudan silinir ve aynı hesapla o sezona yeniden katılamazsın.',
      },
      {
        title: 'Bir şey değişirse',
        text: 'Bu koşullar değişirse sana yeniden sorulur. Kabul edene kadar yeni yarışma oyunu başlatamazsın. Bu koşullardaki bir cümle geçersizse diğerleri geçerli kalır. Yaşadığın ülkenin kanununun sana her durumda verdiği haklar saklıdır.',
      },
    ],
  },
};
