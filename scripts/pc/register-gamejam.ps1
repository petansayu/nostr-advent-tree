# 七草粥ゲームジャムのお知らせを、このPCの定期実行に登録する（C:\dev\web\nostr-advent-tree を最新にしたあとに1回だけ）。
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\register-gamejam.ps1          … 登録する内容を見るだけ
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pc\register-gamejam.ps1 -Apply   … 登録する
param([switch]$Apply)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$repo = 'C:\dev\web\nostr-advent-tree'
$name = 'NostrGamejam-Post'
$job = 'gamejam'

# 1/7〜1/14 の1日5回。日程のお知らせは 9:00 か 18:00 に出て、あとの回は予備と、新しい作品のお知らせ。
# 出すものがない回は何もしない。初詣のお知らせ（12:00・18:00 は 1/15 だけ）とバッジ（21:00）とは時刻をずらしている。
$times = 7..14 | ForEach-Object { $d = '2027-01-{0:00}' -f $_; '09:00', '09:30', '15:00', '18:00', '18:30' | ForEach-Object { "${d}T$_" } }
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
