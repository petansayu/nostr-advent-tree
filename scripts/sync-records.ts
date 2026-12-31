/**
 * バッジの配りもれを防ぐ（このPCから動かす。鍵は使わない）。
 * GitHub から読める日本のリレーはやぶみだけなので、やぶみに無い参加の記録があると、その人が数えられない。
 *
 *   npx tsx scripts/sync-records.ts --event=oshogatsu            … 配る前：3つのリレーで数え、やぶみに無い記録を本人の署名のまま送り直す
 *   npx tsx scripts/sync-records.ts --event=oshogatsu --dry-run  … 送らずに、人数と足りない記録だけ出す
 *   npx tsx scripts/sync-records.ts --event=oshogatsu --check    … 配った後：参加した人と、バッジを贈った人を比べる
 *   （初詣は --event=hatsumode。--now=2027-01-02T09:00 は --dry-run のときだけ）
 */
import type { Event } from 'nostr-tools/core';
import { npubEncode } from 'nostr-tools/nip19';
import { makeCtx } from '../src/core/context';
import { badgeTargets, shrineBadgeAddr } from '../src/hatsumode/badge';
import shrineConfig from '../src/hatsumode/config';
import * as shrine from '../src/hatsumode/core';
import { hallBadgeAddr, participants } from '../src/oshogatsu/badge';
import hallConfig from '../src/oshogatsu/config';
import * as hall from '../src/oshogatsu/core';
import { useNodeWebSocket } from './lib/node-ws';
import { missingRecords } from './lib/records';
import { organizer } from './lib/signed';

useNodeWebSocket();
const { fetchMuted, pool, publish } = await import('../src/nostr/relays');
const has = (n: string) => process.argv.includes(`--${n}`);
const arg = (n: string) => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3);
const event = arg('event');
if (event !== 'oshogatsu' && event !== 'hatsumode') throw new Error('--event は oshogatsu か hatsumode で指定してください');
const nowArg = arg('now');
if (nowArg && (!has('dry-run') || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(nowArg))) throw new Error('--now は --dry-run と一緒に 2027-01-02T09:00 の形で指定してください');
const now = nowArg ? Date.parse(`${nowArg}:00+09:00`) / 1000 : Math.floor(Date.now() / 1000);
const isHall = event === 'oshogatsu';
const config = isHall ? hallConfig : shrineConfig;
const ctx = makeCtx(config, '');
const YABU = 'wss://yabu.me';

/** 1つのリレーの記録を全部読む。1回に返る数はリレーごとに違うので、新しいものが出なくなるまで読む */
async function readAll(url: string): Promise<Map<string, Event>> {
  const out = new Map<string, Event>();
  await pool.ensureRelay(url, { connectionTimeout: 8000 });
  let until: number | undefined;
  for (let i = 0; i < 200; i++) {
    const page = await pool.querySync([url], { kinds: [config.kind], '#t': [ctx.tTag], limit: 200, ...(until === undefined ? {} : { until }) }, { maxWait: 8000 });
    const before = out.size;
    for (const e of page) out.set(e.id, e);
    if (out.size === before) break;
    until = Math.min(...page.map((e) => e.created_at));
  }
  return out;
}

const muted = await fetchMuted(ctx, organizer);
const count = (events: Event[]): string[] => (isHall ? participants(hall.collect(ctx, events, now, muted)) : badgeTargets(shrine.collect(ctx, events, now, muted)));
const what = isHall ? '参加した人' : '申し込んで、お参りした人';
const names = (pks: string[]) => pks.map((p) => npubEncode(p)).join(', ');

async function readRelays() {
  const got = new Map<string, Map<string, Event>>();
  await Promise.all(
    config.relays.map(async (u) => {
      try {
        got.set(u, await readAll(u));
      } catch {
        console.log(`注意: ${u} を読めませんでした`);
      }
    }),
  );
  const all = [...new Map([...got.values()].flatMap((m) => [...m])).values()];
  return { got, all, yabu: [...(got.get(YABU)?.values() ?? [])] };
}

let code = 0;
let r = await readRelays();
const people = count(r.all);
console.log(`3つのリレーで数えた${what} ${people.length}人（記録 ${r.all.length}件、読めたリレー ${r.got.size}/${config.relays.length}）`);
if (has('check')) {
  const addr = isHall ? hallBadgeAddr(config, organizer) : shrineBadgeAddr(config, organizer);
  const awards = await pool.querySync(config.relays, { kinds: [8], authors: [organizer], since: Math.floor(Date.now() / 1000) - 40 * 86400 }, { maxWait: 8000 });
  const given = new Set(awards.filter((e) => e.tags.some((t) => t[0] === 'a' && t[1] === addr)).flatMap((e) => e.tags.filter((t) => t[0] === 'p').map((t) => t[1])));
  const miss = people.filter((p) => !given.has(p));
  console.log(`バッジを贈った人 ${given.size}人 / もれ ${miss.length}人${miss.length ? `: ${names(miss)}` : ''}`);
  if (miss.length) code = 1;
} else {
  const lost = () => people.filter((p) => !new Set(count(r.yabu)).has(p));
  console.log(`やぶみだけで数えると ${count(r.yabu).length}人 / 足りない人 ${lost().length}人${lost().length ? `: ${names(lost())}` : ''}`);
  const need = missingRecords(r.all, r.yabu, new Set(people));
  console.log(`やぶみに無い記録 ${need.length}件`);
  if (!r.got.has(YABU)) code = 1;
  else if (need.length && !has('dry-run')) {
    for (const e of need) {
      let res = await publish([YABU], e);
      if (!res.ok.length) res = await publish([YABU], e);
      if (!res.ok.length) console.log(`送り直せなかった記録: ${e.id}（${res.failed.join(', ')}）`);
    }
    r = await readRelays();
    console.log(`送り直したあと、やぶみだけで数えると ${count(r.yabu).length}人 / 足りない人 ${lost().length}人${lost().length ? `: ${names(lost())}` : ''}`);
    if (lost().length) code = 1;
  }
}
pool.destroy();
process.exit(code);
