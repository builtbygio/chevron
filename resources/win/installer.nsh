# Included by electron-builder's NSIS script (script/electron-builder.config.js).
# Puts the chevron and cpm commands on PATH, and takes them off again.
#
# An update runs the old uninstaller first, so this removes the old folder and
# then adds the new one, which may be somewhere else.

!include WinMessages.nsh

!macro chevronPath ACTION
  Push $0
  Push $1
  # "all" is an install for every user of the computer, which runs elevated.
  ${if} $installMode == "all"
    StrCpy $1 "HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Environment"
  ${else}
    StrCpy $1 "HKCU:\Environment"
  ${endif}
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\resources\cli\path.ps1" ${ACTION} "$INSTDIR\bin" "$1"'
  # Not fatal: Chevron works without the commands.
  Pop $0
  ${if} $0 != "0"
    DetailPrint "Could not ${ACTION} the chevron command on PATH ($0)"
  ${endif}
  # So that terminals opened from now on see it without signing out.
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
  Pop $1
  Pop $0
!macroend

!macro customInstall
  !insertmacro chevronPath add
!macroend

!macro customUnInstall
  !insertmacro chevronPath remove
!macroend
