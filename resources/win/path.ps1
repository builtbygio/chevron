# Adds a folder to PATH, or removes it. The installer and uninstaller run this
# (installer.nsh).
#
# Not setx, which cuts PATH at 1024 characters, and not NSIS itself, which
# reads a long value as empty: either could destroy the user's PATH. Not
# [Environment]::GetEnvironmentVariable, which would write %USERPROFILE% and
# the like back expanded.
param(
  [Parameter(Mandatory = $true)][ValidateSet('add', 'remove')][string]$Action,
  [Parameter(Mandatory = $true)][string]$Folder,
  # The key that holds Path: HKCU:\Environment, or the machine's.
  [string]$Key = 'HKCU:\Environment'
)
$ErrorActionPreference = 'Stop'

function Get-Comparable([string]$Entry) {
  [Environment]::ExpandEnvironmentVariables($Entry).Trim().Trim('"').TrimEnd('\')
}

$item = Get-Item -LiteralPath $Key
$exists = $item.GetValueNames() -contains 'Path'
$old = ''
$kind = 'ExpandString'
if ($exists) {
  $old = [string]$item.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
  $kind = $item.GetValueKind('Path')
}

# -eq ignores case, as Windows paths do.
$wanted = Get-Comparable $Folder
$entries = @($old -split ';')
$others = @($entries | Where-Object { (Get-Comparable $_) -ne $wanted })
$present = $others.Count -ne $entries.Count

if ($Action -eq 'add') {
  if ($present) { exit 0 }
  $new = if ($old.Trim(';')) { $old.TrimEnd(';') + ';' + $Folder } else { $Folder }
} else {
  if (-not $present) { exit 0 }
  $new = $others -join ';'
}
Set-ItemProperty -LiteralPath $Key -Name Path -Value $new -Type $kind
