# このPCから、決まった時刻に GitHub の自動投稿・スクリーンショットへ「動け」と合図を送る。
# GitHub の定期実行は遅れたり動かなかったりするため（2026-12-01）。GitHub の定期実行も予備として残っている。
# 秘密鍵はこのPCでは使わない（投稿の署名は GitHub の中だけで行う）。
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\trigger.ps1 -Job post
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\trigger.ps1 -Job screenshot
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\trigger.ps1 -Job badge   … 皆勤賞のバッジ（12/26 9:00 に1回だけ。お祝いの投稿は送らない）
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\trigger.ps1 -Job oshogatsu … おやすみ大広間のお知らせ（1日1回）
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\trigger.ps1 -Job oshogatsu-badge … おやすみ大広間の参加記念バッジ（1/2 9:00）
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\trigger.ps1 -Job hatsumode … ゆるゆる初詣のお知らせ（1/2・1/7・1/11・1/15）
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\trigger.ps1 -Job hatsumode-badge … ゆるゆる初詣の参加記念バッジ（毎晩21時。申し込んだ人だけ）
#
# 記録は logs\pc-trigger.log に残る。
param([ValidateSet('post', 'screenshot', 'badge', 'oshogatsu', 'oshogatsu-badge', 'hatsumode', 'hatsumode-badge')][string]$Job = 'post')
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $repo
New-Item -ItemType Directory -Force "$repo\logs" | Out-Null
$log = "$repo\logs\pc-trigger.log"
function Write-Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') [$Job] $m" | Out-File -Append -Encoding utf8 $log }
$R = 'petansayu/nostr-advent-tree'

try {
  if ($Job -eq 'screenshot') {
    & gh workflow run daily-screenshot.yml -R $R
    Write-Log "スクリーンショットに合図を送りました（終了コード $LASTEXITCODE）"
    exit 0
  }

  # 自動投稿、または皆勤賞のバッジ（お祝いの投稿は送らない。投稿はぺぇさんが文面を確かめてから手動で）
  if ($Job -eq 'badge') { $wf = 'awards.yml'; $wfArgs = @('-f', 'what=badge', '-f', 'dry_run=false'); $label = '皆勤賞のバッジ' }
  elseif ($Job -eq 'oshogatsu') { $wf = 'oshogatsu-post.yml'; $wfArgs = @('-f', 'dry_run=false'); $label = 'おやすみ大広間のお知らせ' }
  elseif ($Job -eq 'oshogatsu-badge') { $wf = 'oshogatsu-badge.yml'; $wfArgs = @('-f', 'dry_run=false'); $label = 'おやすみ大広間の参加記念バッジ' }
  elseif ($Job -eq 'hatsumode') { $wf = 'hatsumode-post.yml'; $wfArgs = @('-f', 'dry_run=false'); $label = 'ゆるゆる初詣のお知らせ' }
  elseif ($Job -eq 'hatsumode-badge') { $wf = 'hatsumode-badge.yml'; $wfArgs = @('-f', 'dry_run=false'); $label = 'ゆるゆる初詣の参加記念バッジ' }
  else { $wf = 'daily-post.yml'; $wfArgs = @('-f', 'dry_run=false'); $label = '自動投稿' }

  # 最終日の朝だけ：前の日までの飾りの合計を、このPCから3つのリレーで数えて文面に入れる（GitHub からは1つしか読めないため）
  $now = Get-Date
  if ($Job -eq 'post' -and $now.ToString('yyyy-MM-dd') -eq '2026-12-25' -and $now.Hour -lt 10) {
    $n = (& npx.cmd tsx scripts/count-until.ts --until=2026-12-24 | Select-Object -Last 1)
    if ($LASTEXITCODE -eq 0 -and "$n" -match '^[1-9][0-9]*$') {
      $wfArgs += @('-f', "final_total=$n")
      Write-Log "12/24 までの飾り: ${n}個"
    } elseif ($now.ToString('HH:mm') -lt '08:15') {
      Write-Log '飾りを数えられなかったので、次の回（8:20）でもう一度試します'
      exit 1
    } else {
      Write-Log '飾りを数えられなかったので、数の入らない前の文面で投稿します'
    }
  }
  $before = (& gh run list -R $R --workflow $wf --limit 1 --json databaseId -q '.[0].databaseId')
  & gh workflow run $wf -R $R @wfArgs
  Write-Log "${label}に合図を送りました（終了コード $LASTEXITCODE）"

  # 始まった実行を見つけて、終わるまで待つ（最大10分）
  $id = $null
  for ($i = 0; $i -lt 20 -and -not $id; $i++) {
    Start-Sleep -Seconds 6
    $latest = (& gh run list -R $R --workflow $wf --limit 1 --json databaseId -q '.[0].databaseId')
    if ($latest -and $latest -ne $before) { $id = $latest }
  }
  if ($id) {
    for ($i = 0; $i -lt 60; $i++) {
      $st = (& gh run view $id -R $R --json status -q .status)
      if ($st -eq 'completed') { break }
      Start-Sleep -Seconds 10
    }
    $c = (& gh run view $id -R $R --json conclusion -q .conclusion)
    Write-Log "実行 $id の結果: $c"
  } else {
    Write-Log '始まった実行が見つかりませんでした'
  }

  # GitHub から届かない日本のリレーへ、このPCから送り直す（鍵は使わない）
  $out = & npx.cmd tsx scripts/relay-posts.ts 2>&1 | Out-String
  Write-Log ("日本のリレーへ: " + $out.Trim())
} catch {
  Write-Log "エラー: $($_.Exception.Message)"
  exit 1
}
