# Nostr Advent Tree

Nostrユーザーが1日1回ガチャを引いてオーナメントを飾り、みんなで1本のクリスマスツリーを育てるWeb企画。
サーバーは持たず、データはすべてNostrのリレーに保存する。

- 2026: https://petansayu.github.io/nostr-advent-tree/2026/
- テスト用の設定: `?test=1&date=2026-12-10`（dタグ・tタグがテスト用になり、本番のデータと混ざらない）

## 開発

```
npm install
npm run dev      # http://localhost:5173/nostr-advent-tree/2026/
npm test         # ガチャ・判定などのテスト
npm run build
node scripts/check-relays.mjs [tタグ]   # 各リレーに保存されているか確かめる
```

## 年ごとの設定

`src/config/<年>.ts` に、期間・タグ・ガチャの文字列・オーナメント一覧・成長演出をまとめている。
来年は設定ファイルと `<年>/index.html`、`src/years/<年>.ts` を足し、`vite.config.ts` の input に追加する。
**公開済みの年の設定（特にオーナメントの並び順とガチャの文字列）は変えない。**

## 毎日のお知らせ（自動投稿）

`.github/workflows/daily-post.yml` が12/1〜12/25 だけ企画用アカウントから投稿する。GitHub の予約は使わず、下のPCからの合図だけで動く（GitHub の予約は6〜7時間遅れ、次の時間帯の投稿を早く出してしまったため）。1つの時間帯につき2回合図し、先に投稿できた1回だけが投稿し、あとの回は「投稿済み」で何もしない。
送り先は、サイトの3つのリレーに nos.lol・relay.damus.io・nostr.mom を足したもの（やぶみは GitHub のネットワークによっては書き込みを断り、ほかの2つは GitHub からつながらないため）。
ぺぇさんのPCのタスク スケジューラ（`NostrAdventTree-Post`：7:50 / 8:20 / 11:50 / 12:20 / 20:50 / 21:20、`NostrAdventTree-Screenshot`：0:10、どちらも12/26まで）から `scripts/pc/trigger.ps1` で合図を送る。投稿のあと、`scripts/relay-posts.ts` が自動投稿を日本の3つのリレーに送り直す（やぶみは GitHub からの書き込みを「Country US not allowed」で断るため。署名済みのものを送り直すだけで、PCでは秘密鍵を使わない）。記録は `logs/pc-trigger.log`。
リレーに書き込めるかは、Actions の「Probe relays」で確かめられる（使い捨ての鍵で、保存されないイベントを送るだけ）。

- 秘密鍵はリポジトリの Secrets に `NOSTR_NSEC` として登録する（コードには書かない）
- 手動で動かす：GitHub の Actions → Daily post → Run workflow。最初は「投稿せずに文面だけ確かめる」がON
- 手元で文面を見る：`npm run post -- --dry-run --date=2026-12-10 --slot=noon`
- 同じ日・同じ時間帯の投稿がもうあれば、何もしない
- 失敗すると GitHub からメールが届くので、そのときは手動で投稿する
- **記事のリンク**：Settings → Secrets and variables → Actions → Variables に `ARTICLE_URL` を作ると、12/24・12/25 の投稿の最後に「Nostr Advent Calendar 2026 にこの企画の記事を書きました → （URL）」が入る。空なら今までどおり。手元で試す：`npm run post -- --dry-run --date=2026-12-24 --slot=noon --article-url=https://...`

## 記事用の集計

`npm run stats`（この日までなら `-- --until=2026-12-23`）で、サイトと同じ判定で数えて `stats/2026-daily.csv`（日付・飾りの数・累計・参加人数・レア・限定）と `stats/2026-summary.csv`（飾りの合計・期間全体の参加人数・毎日参加した人）を出す。読むだけで何度でも実行できる。
GitHub の Actions → Stats → Run workflow でも動き、CSV は Artifacts からダウンロードできる（GitHub からは yabu.me だけを読むので、数が少し違うことがある）。

## 毎日のスクリーンショット

`.github/workflows/daily-screenshot.yml` が日本時間の 0:05 に動き、前の日の終わり（23:59 の時点）のツリーを撮って `screenshots/2026/YYYY-MM-DD.png` に保存する（12/1〜12/25 の分だけ）。

- サイトを `?snapshot=YYYY-MM-DD` で開いて撮る。その日より後の飾りは数えず、ログインやボタンも出ない見るだけの表示なので、定期実行が遅れても同じ画像になる
- 撮り直し：GitHub の Actions → Daily screenshot → Run workflow で日付を入れる（`test` にチェックすると、テスト用のデータで撮ってダウンロード用に残すだけ）
- 手元で撮る：`npx tsx scripts/screenshot.ts --date=2026-12-01`（初回だけ `npx playwright install chromium`）

## 荒らし対策（ミュート）

企画用アカウントのミュートリスト（kind 10000）の**公開**の部分に入っているものは、サイトにも自動投稿の数にも出ない。非公開（暗号化）で入れたミュートはサイトには効かない。

- `["p", 公開鍵]` … その人の飾りをすべて消す
- `["a", "31225:公開鍵:dタグ"]` … その人のその日の飾りだけ消す（メッセージを直されても消えたまま）
- **サイト上でミュートする**：企画用アカウントでログインすると、飾りの詳細に「この飾りを消す」「この人の飾りをすべて消す」が出る。上の「ミュートの一覧」から外せる。署名するのはこのときだけ kind 10000 も（ほかの人は kind 31225 と kind 1 だけ）

- 効いているか確かめる：GitHub の Actions → Check mutes → Run workflow（npub を入れると、その人が消えているかも出る）。読むだけで何も送らない
- 手元で：`npm run mutes -- --npub=npub1...`
- GitHub からは yabu.me にしかつながらないので、ミュートは yabu.me にも届くアプリで行う

## すぐ止めたいとき

困ったことの大きさに合わせて、上から順に。

1. **1つの作品・1人を隠す**：企画用アカウントでサイトにログイン → 作品を開いて「消す」。「ミュートの一覧」から戻せる
2. **初詣のゲストをまとめて隠す**：企画用アカウントで初詣にログイン → 上の「ゲストを隠す」。「ゲストを戻す」で戻せる
3. **自動投稿とバッジを止める**：GitHub の Actions → 左の一覧から止めたいもの → 右上の「…」→ Disable workflow。戻すときは Enable workflow
   - Daily post（ツリーのお知らせ）／ Awards（皆勤賞）／ Oshogatsu・Hatsumode の post と badge
   - もう投稿されたものは、これでは消えない。企画用アカウントで入ったNostrアプリから消す（ほかのリレーには残ることがある）
4. **サイトを止める**：GitHub の Settings → Pages →「…」→ Unpublish site。**3つのサイトが同時に止まる**。戻すときは Actions → Deploy to GitHub Pages → Run workflow
   - 止めている間に main へ push すると、また公開される。長く止めるなら Deploy to GitHub Pages も Disable workflow にする
5. **企画用アカウントの秘密鍵がもれたかもしれないとき**：3 と同じように自動投稿を止め、Settings → Secrets and variables → Actions の `NOSTR_NSEC` を消す。鍵そのものは変えられないので、新しいアカウントを作り、もとのアカウントは使わないよう知らせる

## 画像の変換

ChatGPT で作った画像を `assets/raw/`（ファイル名は `normal-1.png`、`limited-A.png`、`bg-1.png` など）に入れて：

```
npm run assets                      # 指定どおりニアレストネイバーで縮小
npm run assets -- --method=area     # 色を平均してから縮小
```

- 出力：`public/2026/assets/`（オーナメントは `ornaments/<ID>.png`、24×24・共通32色パレット）
- 確認用ページ：`npm run dev` のあと http://localhost:5173/nostr-advent-tree/assets/preview/index.html
- `assets/raw/` は大きいので git に入れていない（元の画像は手元に保管する）

## 参加の記録と皆勤賞

- お祝い画面（12/25 に星が灯ったとき。12/25 からは「結果を見る」ボタンでも）に、参加した日数で分けた3つの枠を出す。順位は付けない。
  - 皆勤賞：25日すべて（メダルの印つき）
  - いっぱい来てくれた：20日以上
  - まあまあ来てくれた：13日以上
  - 皆勤賞以外の人は、名前の横に「（◯日・最長 ◯日連続）」。12/25 は途中経過と書く。
- 記事用：`npm run stats`（または Actions の「Stats」）で `stats/2026-attendance.csv`（参加したすべての人の枠・名前・npub・参加日数・最長の連続日数）も出る。期間全体の CSV に枠ごとの人数も入る。
- 記事用の画像：`npm run results-image`（Stats でも撮る）で `stats/2026-results.png`。12/26 以降に撮れる。
- 皆勤賞の Nostr のバッジ（NIP-58）：PC のタスク `NostrAdventTree-Badge` が 12/26 9:00 に「Awards」（バッジだけ）へ合図を送って自動で贈り、日本のリレーへ送り直す。PC が切れていたら、次につけたときに動く（2027/1/10 まで）。
- 皆勤賞のお祝いの投稿：文面をぺぇさんが確かめてから、Actions の「Awards」で「post」を選んで手動で出す。初めは「送らずに中身だけ確かめる」。
- メダル・バッジの絵は ChatGPT 製（`assets/raw/awards/` の medal.webp・badge.webp）。`npx tsx scripts/convert-awards.ts` で、`public/2026/assets/medal.png`（マスを1ドットに戻した 17×22）、`public/2026/badge-perfect.png`（1024×1024）、`public/2026/badge-perfect-256.png`（256×256）を作る。
- テスト：`?test=1&date=2026-12-26&regulars=12&results=1`（何日も来る仮の人を作って、お祝い画面を出す）。

## 窓のカレンダー

ツリーの下に 1〜25 の窓を並べる（`src/ui/calendar.ts`、開けられるかの決まりは `src/core/windows.ts`）。
- 今日の窓は、その日に自分が飾ったら開けられる。過ぎた日の窓は、だれでも（ログインしていなくても）開けられる。先の日は開けられない。
- 開けると、その日の限定の飾りと、ぺぇさんの一言（`src/config/windows-2026.ts`）が出る。その日の絵を足すときは `public/2026/assets/windows/YYYY-MM-DD.png` に置く（なければ出さない）。
- 一度開けた窓は、その端末では開いたまま（端末に保存）。スクリーンショット（`?snapshot=`）には出さない。
- 扉はぺぇさんの絵（赤＝ふつう、緑＝今日、紫＝まだ）。`assets/raw/windows/doors.png` を `npx tsx scripts/convert-doors.ts` で `public/2026/assets/door-*.png`（192×192）にする。数字は札の上にサイトが重ねる。

