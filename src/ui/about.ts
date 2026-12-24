import type { YearConfig } from '../config/types';
import { h, overlay } from './dom';

type Site = 'tree' | 'hall' | 'shrine';

/** サイトごとに違うところ：公開される記録と、その使いみち */
const records: Record<Site, { what: string; use: string }> = {
  tree: { what: '飾りとメッセージ', use: '参加した日数の集計、皆勤賞のお祝いの投稿（お名前が載ります）とバッジ' },
  hall: { what: '寝た記録・寝言・夢・おみくじ', use: '参加した人数の集計と、参加記念バッジ' },
  shrine: { what: '初夢・おみくじ・絵馬・書き初め・バッジの申し込み', use: '参加した人数の集計と、申し込んだ人への参加記念バッジ' },
};

/** ページのいちばん下に置く「このサイトについて」 */
export function aboutLink(config: YearConfig, site: Site): HTMLElement {
  return h('footer', { class: 'about-link' }, h('button', { class: 'link', type: 'button', onclick: () => openAbout(config, site) }, 'このサイトについて'));
}

function openAbout(config: YearConfig, site: Site) {
  const { what, use } = records[site];
  const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
  const file = (path: string) => `${import.meta.env.BASE_URL}${path}`;
  const list = (...items: (string | false)[]) => h('ul', {}, ...items.map((t) => t && h('li', {}, t)));
  overlay(
    h(
      'div',
      { class: 'about' },
      h('h2', {}, 'このサイトについて'),
      h('p', {}, 'ぺぇが個人で開いている、無料の企画です。広告やアクセス解析は入れていません。'),
      h('h3', {}, '公開されるもの'),
      list(
        `${what}は、日時や公開鍵といっしょにNostrのリレーに送られ、だれでも見られます。`,
        site === 'shrine' && 'ゲストの絵馬・書き初めと、よびなも同じです。ゲストの初夢とおみくじは、どこにも送りません。',
        '一度送ったものは、あとから完全には消せません。本名や連絡先など、知られて困ることは書かないでください。',
        `送られた記録は、このサイトでの表示、${use}に使います。`,
      ),
      h('h3', {}, 'お使いの端末に残るもの'),
      list(
        'ログインの情報や、読み込んだ名前とアイコンの場所などを、ブラウザの中に保存します。ログインの情報は、ログアウトすると消えます。',
        site === 'shrine' && 'ゲストの記録は、ブラウザに残ります。このサイトのデータをブラウザの設定から消すと、なくなります（つづきからは遊べなくなります）。',
      ),
      h('h3', {}, 'ほかのサーバーとの通信'),
      h('p', {}, 'サイトを置いているGitHub、記録を置いているリレー、参加した人のアイコン画像があるサーバーに、IPアドレスなどが伝わります。'),
      h('h3', {}, '困ったとき・消してほしいとき'),
      h('p', {}, link(`https://pyon-nostr.vercel.app/${config.organizerNpub}`, '企画用アカウント'), 'に、Nostrの返信で知らせてください。確かめて、このサイトに出ないようにします（リレーに残った記録までは、消せないことがあります）。'),
      h('h3', {}, '使わせてもらっているもの'),
      h(
        'p',
        {},
        link(file('licenses.txt'), 'プログラムの部品のライセンス'),
        ...(site === 'shrine' ? ['、書体 ', link(file('hatsumode/YujiBoku-OFL.txt'), 'Yuji Boku'), '・', link(file('hatsumode/KaiseiDecol-OFL.txt'), 'Kaisei Decol')] : []),
      ),
    ),
  );
}
