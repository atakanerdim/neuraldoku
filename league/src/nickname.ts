import type { Context } from './env';
import { Refusal } from './env';
import type { Player } from './players';
import { forgetRankings } from './ranking';

/** Letters that accents do not explain, and characters that are easily taken for others. */
const LOOK_ALIKES: Record<string, string> = {
  æ: 'ae',
  đ: 'd',
  ð: 'd',
  ħ: 'h',
  ı: 'i',
  ł: 'i',
  l: 'i',
  ø: 'o',
  œ: 'oe',
  ß: 'ss',
  þ: 'th',
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
};

/** Case, accents, separators and look-alikes do not make another nickname. */
export const keyOf = (nick: string) =>
  nick
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\p{M}\s_.-]/gu, '')
    .replace(/./gu, (letter) => LOOK_ALIKES[letter] ?? letter);

/** Would look as if the game itself were speaking. */
const RESERVED = [
  'neuraldoku',
  'league',
  'owner',
  'admin',
  'moderator',
  'support',
  'official',
  'google',
  'cloudflare',
  'yönetici',
  'destek',
].map(keyOf);
/**
 * Only the plainest words, in English and Turkish; the rest is left to reports. Short words are
 * refused as a word of their own, because they are also parts of harmless ones.
 */
const RUDE = ['fuck', 'nigger', 'hitler', 'orospu', 'siktir', 'yarrak', 'pezevenk', 'gavat'];
const RUDE_ALONE = [
  'sik',
  'amk',
  'aq',
  'got',
  'pic',
  'ibne',
  'cunt',
  'shit',
  'rape',
  'nazi',
  'kkk',
];

/** A telephone number or a date of birth would be public, and an address would be an advertisement. */
const MOST_DIGITS = 6;
const ADDRESS = /\.(com|net|org|info|io|co|me|app|site|shop|xyz|tr|de|ru)$/i;

export function readNick(input: unknown): { nick: string; key: string } {
  const nick = typeof input === 'string' ? input.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  // Marks that belong to no single letter can be stacked until they cover the lines around them.
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(nick)) throw new Refusal(400, 'bad_nick');
  const key = keyOf(nick);
  // Only Latin letters: those of other alphabets can look the same, such as the Cyrillic a.
  if ([...nick].length > 16 || !/^[a-z0-9]{3,}$/.test(key)) throw new Refusal(400, 'bad_nick');
  const words = nick.split(/[\s_.-]+/).map(keyOf);
  const refused =
    nick.replace(/\P{N}/gu, '').length > MOST_DIGITS ||
    ADDRESS.test(nick) ||
    [...RESERVED, ...RUDE].some((word) => key.includes(word)) ||
    RUDE_ALONE.some((word) => key === word || words.includes(word));
  if (refused) throw new Refusal(400, 'refused_nick');
  return { nick, key };
}

/** A nickname is chosen once; again only after the owner has hidden it. */
export async function chooseNick(context: Context, player: Player, input: unknown) {
  const { env } = context;
  const { nick, key } = readNick(input);
  try {
    const changed = await env.DB.prepare(
      `UPDATE player SET nick = ?, nick_key = ?, nick_hidden = 0
       WHERE id = ? AND (nick IS NULL OR nick_hidden = 1)`,
    )
      .bind(nick, key, player.id)
      .run();
    if (changed.meta.changes === 0) throw new Refusal(409, 'nick_chosen');
  } catch (error) {
    if (String(error).includes('UNIQUE')) throw new Refusal(409, 'nick_taken');
    throw error;
  }
  await env.DB.prepare('DELETE FROM report WHERE player = ?').bind(player.id).run();
  // The lists of weeks that are over are not worked out again by themselves.
  if (player.nick_hidden) await forgetRankings(context);
  return { nick };
}
