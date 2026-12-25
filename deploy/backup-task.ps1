# Chỉ xem cấu hình khi chưa chọn -Enable hoặc -Disable.
[CmdletBinding(DefaultParameterSetName='Preview')]
param(
  [Parameter(ParameterSetName='Enable',Mandatory=$true)][switch]$Enable,
  [Parameter(ParameterSetName='Disable',Mandatory=$true)][switch]$Disable,
  [ValidatePattern('^([01][0-9]|2[0-3]):[0-5][0-9]$')][string]$At = '21:30'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$name = 'GocShop-Backup-Live'
$node = Join-Path $root '.runtime\node-v24.24.0-win-x64\node.exe'
if (-not (Test-Path -LiteralPath $node -PathType Leaf)) {
  $node = (Get-Command 'node.exe' -CommandType Application | Select-Object -First 1).Source
}
$script = Join-Path $root 'scripts\shop-backup.js'
$arguments = '"' + $script + '" --live'
if (-not $Enable -and -not $Disable) {
  Write-Output "Xem truoc | $name | $At | $node $arguments | $root"
  Write-Output 'Chua tao lich. Can tai khoan Windows dang dang nhap va ban sao da kiem tra.'
  return
}
$existing = Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if ($existing) {
  if ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Arguments -ne $arguments -or
      $existing.Actions[0].WorkingDirectory -ne $root -or $existing.Actions[0].Execute -ne $node) {
    throw 'Da co tac vu khac cung ten. Giu nguyen tac vu do.'
  }
  if ($Disable) { Disable-ScheduledTask -InputObject $existing; return }
  if ($existing.State -eq 'Disabled') { Enable-ScheduledTask -InputObject $existing; return }
  throw 'Lich da bat. Kiem tra gio chay trong Task Scheduler.'
}
if ($Disable) { throw 'Chua co lich sao luu cua shop.' }
if (-not (Test-Path -LiteralPath $script -PathType Leaf)) { throw 'Khong tim thay shop-backup.js.' }
$action = New-ScheduledTaskAction -Execute $node -Argument $arguments -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger $trigger -Settings $settings -Principal $principal
