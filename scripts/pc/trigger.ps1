# このPCから、決まった時刻に GitHub の自動投稿・スクリーンショットへ「動け」と合図を送る。
# GitHub の定期実行は遅れたり動かなかったりするため（2026-12-01）。GitHub の定期実行も予備として残っている。
# 秘密鍵はこのPCでは使わない（投稿の署名は GitHub の中だけで行う）。
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\trigger.ps1 -Job post
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\trigger.ps1 -Job screenshot
#
# 記録は logs\pc-trigger.log に残る。
param([ValidateSet('post', 'screenshot')][string]$Job = 'post')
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

  $before = (& gh run list -R $R --workflow daily-post.yml --limit 1 --json databaseId -q '.[0].databaseId')
  & gh workflow run daily-post.yml -R $R -f dry_run=false
  Write-Log "自動投稿に合図を送りました（終了コード $LASTEXITCODE）"

  # 始まった実行を見つけて、終わるまで待つ（最大10分）
  $id = $null
  for ($i = 0; $i -lt 20 -and -not $id; $i++) {
    Start-Sleep -Seconds 6
    $latest = (& gh run list -R $R --workflow daily-post.yml --limit 1 --json databaseId -q '.[0].databaseId')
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
