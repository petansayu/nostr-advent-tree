import shrine from '../hatsumode/config';
import hall from '../oshogatsu/config';

/**
 * 企画用アカウントのプロフィール（kind 0）を、企画の始まりに合わせて書き換える（2026-12-26 ぺぇさんの希望）。
 * 書き換えるのは name / display_name / picture / banner / about だけで、ほかの項目はそのまま残す。
 * ぺぇさんが手で直したプロフィールは上書きしない（nextProfile の説明を参照）。
 */
export const TREE_NAME = 'Nostr Advent Tree';
export const ACCOUNT_NAME = 'ぺぇの季節の企画';
const IMAGES = 'https://petansayu.github.io/nostr-advent-tree/account/';
const ADMIN = '管理：ぺぇ（ npub1ddhpnnj84ytuhcf6vlhtgpf6nvcpu78vny2p8e64f9fs3rkk95ashxgr8s ）';
const jst = (s: string) => Date.parse(`${s}:00+09:00`) / 1000;

export const ABOUTS: { from: number; about: string }[] = [
  {
    from: jst('2026-12-26T20:00'),
    about: [
      'ぺぇがNostrでひらく、季節の企画のアカウントです。',
      'いまは「もういくつ寝るとお正月 〜おやすみ大広間〜」（2026/12/26〜2027/1/1）を開催中。',
      '1日1回「おやすみ」を押して、夢をひとつ見ましょーね🐏',
      `${hall.siteUrl} #${hall.tTag}`,
      '',
      ADMIN,
    ].join('\n'),
  },
  {
    from: jst('2027-01-02T05:00'),
    about: [
      'ぺぇがNostrでひらく、季節の企画のアカウントです。',
      'いまは「ゆるゆる初詣」（2027/1/2〜1/15）を開催中。',
      'いつでも、のんびりお参りに来てくださいね🎍',
      `${shrine.siteUrl} #${shrine.tTag}`,
      '',
      ADMIN,
    ].join('\n'),
  },
];
/** これより後は何もしない（初詣が終わったあとに、古い案内へ書き換えないため） */
const END = jst('2027-01-16T00:00');

export type Profile = Record<string, unknown>;

/**
 * いま書き換えるべき新しいプロフィール。書き換えないときは null。
 * 書き換えるのは、今のプロフィールが「ツリーのときの名前のまま」か「前の段階でこの仕組みが書いた自己紹介のまま」のときだけ。
 */
export function nextProfile(current: Profile, now: number): Profile | null {
  if (now >= END) return null;
  const i = ABOUTS.filter((a) => now >= a.from).length - 1;
  if (i < 0) return null;
  const ours = current.name === TREE_NAME || ABOUTS.slice(0, i).some((a) => a.about === current.about);
  if (!ours) return null;
  return {
    ...current,
    name: ACCOUNT_NAME,
    display_name: ACCOUNT_NAME,
    picture: `${IMAGES}icon.png`,
    banner: `${IMAGES}header.png`,
    about: ABOUTS[i].about,
  };
}
