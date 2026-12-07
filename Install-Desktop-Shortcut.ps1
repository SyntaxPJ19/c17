$WshShell = New-Object -comObject WScript.Shell
$DesktopPath = [System.Environment]::GetFolderPath([System.Environment+SpecialFolder]::Desktop)
$ShortcutPath = Join-Path $DesktopPath "C17 – REPORT ON APPOINTMENT ISSUED.lnk"
$TargetPath = Join-Path $PSScriptRoot "C17.exe"

$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $TargetPath
$Shortcut.WorkingDirectory = $PSScriptRoot
$Shortcut.Description = "C17 - Report on Appointment Issued (HRMO Office System)"
$Shortcut.Save()

Write-Host "Created Desktop Shortcut at: $ShortcutPath"
