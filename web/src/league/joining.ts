/**
 * What stands on the page for joining, next to the terms (terms.ts) and the privacy notice
 * (notice.ts). The three stay apart on purpose: terms are accepted, a notice is only read, and
 * explicit consent is asked for by itself.
 * DRAFT: not reviewed by a lawyer.
 */
import type { NEEDED } from './rules';
import type { Language } from './texts';

export type Box = (typeof NEEDED)[number] | 'models';

type Joining = {
  terms: { about: string; read: string };
  notice: { about: string; read: string };
  consent: { title: string; about: string };
  needed: string;
  optional: string;
  boxes: Record<Box, string>;
  missing: string;
  staysSignedIn: string;
  signIn: string;
  agree: string;
  noGmail: string;
};

export const JOINING: Record<Language, Joining> = {
  en: {
    terms: {
      about:
        'Free, no prizes, one account, no solving programs. Your nickname and results are public. The organizer’s liability is limited.',
      read: 'Read the terms',
    },
    notice: {
      about:
        'Your real name and e-mail address are not kept. League data is processed abroad and deleted 30 days after the season or when you leave; the notice names the few exceptions. You can object to the checks.',
      read: 'Read the notice',
    },
    consent: {
      title: 'Explicit consent',
      about:
        'You can take this consent back at any time on the page “Your league data” by clearing the box. You stay in the league.',
    },
    needed: 'Needed to join',
    optional: 'Optional, you can play without it',
    boxes: {
      terms: 'I am 18 or older and I accept the terms of participation.',
      notice: 'I have read and understood the privacy notice.',
      models:
        'I give my explicit consent to a copy of my league games being kept without my nickname until 30 days after the season ends, and being used to measure the game’s AI models. Reports publish only overall results that show no single person.',
    },
    missing: 'To join, tick the two boxes marked as needed. The last one is up to you.',
    staysSignedIn: 'You stay signed in on this device until you sign out.',
    signIn: 'Sign in with Google',
    agree: 'Play this season',
    noGmail: 'No Gmail? You can open a free Google Account with your own e-mail address.',
  },
  tr: {
    terms: {
      about:
        'Ücretsiz, ödülsüz, tek hesapla, çözücü program olmadan. Nickin ve sonuçların herkese açıktır. Düzenleyenin sorumluluğu sınırlıdır.',
      read: 'Koşulları oku',
    },
    notice: {
      about:
        'Gerçek adın ve e-posta adresin saklanmaz. Yarışma verilerin yurt dışında işlenir, sezondan 30 gün sonra ya da ayrıldığında silinir; birkaç istisna metinde yazar. Denetimlere itiraz edebilirsin.',
      read: 'Aydınlatma metnini oku',
    },
    consent: {
      title: 'Açık rıza',
      about:
        'Bu rızayı “Your league data” sayfasında işareti kaldırarak istediğin an geri alabilirsin. Yarışmada kalırsın.',
    },
    needed: 'Katılmak için gerekli',
    optional: 'İsteğe bağlı, işaretlemesen de yarışırsın',
    boxes: {
      terms: '18 yaşında ya da daha büyüğüm ve katılım koşullarını kabul ediyorum.',
      notice: 'Aydınlatma metnini okudum ve anladım.',
      models:
        'Yarışmadaki oyunlarımın bir kopyasının, nickim olmadan, sezon bittikten 30 gün sonrasına kadar tutulmasına ve oyunun yapay zekâ modellerini ölçmek için kullanılmasına açık rıza veriyorum. Raporlarda yalnız kimseyi tek tek göstermeyen toplu sonuçlar yayımlanır.',
    },
    missing: 'Katılmak için gerekli olan iki kutuyu işaretle. Sonuncusu sana kalmış.',
    staysSignedIn: 'Çıkış yapana kadar bu cihazda girişin açık kalır.',
    signIn: 'Google ile giriş yap',
    agree: 'Bu sezonu oyna',
    noGmail: 'Gmail’in yoksa kendi e-posta adresinle ücretsiz bir Google hesabı açabilirsin.',
  },
};
