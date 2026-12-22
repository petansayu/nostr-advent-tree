# おやすみ大広間のお知らせを、このPCの定期実行に登録する（公開して、C:\dev\web\nostr-advent-tree を最新にしたあとに1回だけ）。
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\register-oshogatsu.ps1          … 登録する内容を見るだけ
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\register-oshogatsu.ps1 -Apply   … 登録する
#   -Badge を付けると、お知らせではなく参加記念バッジ（1/2 9:00）のほうを扱う
param([switch]$Apply, [switch]$Badge)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$repo = 'C:\dev\web\nostr-advent-tree'
$name = if ($Badge) { 'NostrOshogatsu-Badge' } else { 'NostrOshogatsu-Post' }
$job = if ($Badge) { 'oshogatsu-badge' } else { 'oshogatsu' }

# 2回目は、1回目が失敗したときの予備（投稿済みなら何もしない）
$times = @('2026-12-26T20:00', '2026-12-26T20:30')
27..31 | ForEach-Object { $times += "2026-12-${_}T21:00", "2026-12-${_}T21:30" }
$times += '2027-01-01T00:00', '2027-01-01T00:30'
if ($Badge) { $times = @('2027-01-02T09:00', '2027-01-02T09:30') }
$triggers = $times | ForEach-Object { New-ScheduledTaskTrigger -Once -At ([datetime]$_) }
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -WorkingDirectory $repo -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$repo\scripts\pc\trigger.ps1`" -Job $job"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
$task = New-ScheduledTask -Action $action -Trigger $triggers -Settings $settings

$task.Triggers | ForEach-Object { $_.StartBoundary }
"$($task.Actions.Execute) $($task.Actions.Arguments)"
if (-not $Apply) { '見るだけ（登録していません）'; return }
if (-not (Select-String -Quiet -SimpleMatch "'$job'" "$repo\scripts\pc\trigger.ps1")) { throw "$repo がまだ最新ではありません" }
Register-ScheduledTask -TaskName $name -InputObject $task | Out-Null
"$name を登録しました"
