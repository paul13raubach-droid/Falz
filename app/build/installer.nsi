; Falz-Setup: ein eigenes, schwarzes Fenster statt des üblichen Assistenten.
; electron-builder liefert APP_64 (die gepackte App), VERSION und die Plugin-Ordner.
!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "FileFunc.nsh"
!include "WinMessages.nsh"

!define EXE "Falz.exe"
!define AUMID "de.falz.mail"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Falz"
!define ART "${BUILD_RESOURCES_DIR}/installer"
!define W 560
!define H 470
!define TOP 112
!define MIDDLE 208

Name "Falz"
Caption "Falz einrichten"
UninstallCaption "Falz entfernen"
BrandingText " "
RequestExecutionLevel user
ManifestSupportedOS all
ManifestDPIAware false
XPStyle on
SetFont "Segoe UI" 9
ShowInstDetails nevershow
ShowUninstDetails nevershow
AutoCloseWindow true
InstallDir "$LOCALAPPDATA\Programs\Falz"
InstallDirRegKey HKCU "Software\Falz" "InstallDir"
Icon "${PROJECT_DIR}/build/icon.ico"
UninstallIcon "${PROJECT_DIR}/build/icon.ico"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/German.nlf"

Var Dialog
Var DirBox
Var DeskBox
Var DataBox
Var WantDesk
Var WipeData
Var Launch
Var Art

Page custom SetupShow SetupLeave
Page instfiles "" InstShow
Page custom DoneShow DoneLeave
UninstPage custom un.AskShow un.AskLeave
UninstPage instfiles "" un.InstShow
UninstPage custom un.DoneShow

; ---------- Aussehen ----------
!macro Theme HWND NAME
  System::Call 'uxtheme::SetWindowTheme(p ${HWND}, w "${NAME}", p 0)'
!macroend

!macro Offscreen ID
  GetDlgItem $0 $HWNDPARENT ${ID}
  System::Call 'user32::SetWindowPos(p r0, p 0, i -900, i -900, i 0, i 0, i 0x15)'
!macroend

!macro Picture NAME X Y WIDTH HEIGHT
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i 0x5000000E, i ${X}, i ${Y}, i ${WIDTH}, i ${HEIGHT}, p $HWNDPARENT, p 0, p 0, p 0) p.r0'
  System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\${NAME}.bmp", i 0, i 0, i 0, i 0x10) p.r1'
  SendMessage $0 0x172 0 $1
!macroend

; Weiße Pille als Knopf. Der echte Knopf liegt außerhalb des Fensters, damit die Eingabetaste funktioniert.
!macro Pill NAME Y CLICK
  ${NSD_CreateBitmap} 64 ${Y} 432 44 ""
  Pop $1
  ${NSD_SetImage} $1 "$PLUGINSDIR\${NAME}.bmp" $Art
  ${NSD_OnClick} $1 ${CLICK}
!macroend

!macro Text X Y WIDTH HEIGHT COLOR TEXT
  ${NSD_CreateLabel} ${X} ${Y} ${WIDTH} ${HEIGHT} "${TEXT}"
  Pop $1
  SetCtlColors $1 ${COLOR} 0x000000
!macroend

!macro Shell UN
Function ${UN}.onGUIInit
  InitPluginsDir
  File "/oname=$PLUGINSDIR\head.bmp" "${ART}/head.bmp"
  File "/oname=$PLUGINSDIR\envelope.bmp" "${ART}/envelope.bmp"
  File "/oname=$PLUGINSDIR\b_close.bmp" "${ART}/b_close.bmp"
  System::Call 'uxtheme::#135(i 2)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)'
  SetCtlColors $HWNDPARENT 0xF2F2F2 0x000000

  ; Fenster so groß machen, dass innen genau W x H Platz ist, und in die Mitte setzen
  System::Call '*(i, i, i, i) p.r9'
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, p r9)'
  System::Call '*$9(i.r1, i.r2, i.r3, i.r4)'
  IntOp $3 $3 - $1
  IntOp $4 $4 - $2
  System::Call 'user32::GetClientRect(p $HWNDPARENT, p r9)'
  System::Call '*$9(i, i, i.r5, i.r6)'
  System::Free $9
  IntOp $3 $3 - $5
  IntOp $3 $3 + ${W}
  IntOp $4 $4 - $6
  IntOp $4 $4 + ${H}
  System::Call 'user32::GetSystemMetrics(i 0) i.r1'
  System::Call 'user32::GetSystemMetrics(i 1) i.r2'
  IntOp $1 $1 - $3
  IntOp $1 $1 / 2
  IntOp $2 $2 - $4
  IntOp $2 $2 / 2
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r1, i r2, i r3, i r4, i 0x14)'

  !insertmacro Offscreen 1
  !insertmacro Offscreen 2
  !insertmacro Offscreen 3
  !insertmacro Offscreen 1028
  !insertmacro Offscreen 1256
  !insertmacro Offscreen 1034
  !insertmacro Offscreen 1035
  !insertmacro Offscreen 1036
  !insertmacro Offscreen 1037
  !insertmacro Offscreen 1038
  !insertmacro Offscreen 1039
  !insertmacro Offscreen 1045
  GetDlgItem $0 $HWNDPARENT 1018
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i ${TOP}, i ${W}, i ${MIDDLE}, i 0x14)'
  !insertmacro Picture head 0 0 560 112
  !insertmacro Picture envelope 0 320 560 150
FunctionEnd

Function ${UN}Next
  Pop $0
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${BM_CLICK} 0 0
FunctionEnd

Function ${UN}InstShow
  FindWindow $2 "#32770" "" $HWNDPARENT
  SetCtlColors $2 0xF2F2F2 0x000000
  System::Call 'user32::SetWindowPos(p r2, p 0, i 0, i ${TOP}, i ${W}, i ${MIDDLE}, i 0x14)'
  GetDlgItem $0 $2 1016
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $2 1027
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $2 1006
  SetCtlColors $0 0xF2F2F2 0x000000
  System::Call 'user32::SetWindowPos(p r0, p 0, i 64, i 40, i 432, i 22, i 0x14)'
  GetDlgItem $0 $2 1004
  System::Call 'uxtheme::SetWindowTheme(p r0, w " ", w " ")'
  System::Call 'user32::SetWindowPos(p r0, p 0, i 64, i 74, i 432, i 10, i 0x14)'
  SendMessage $0 0x409 0 0xF2F2F2
  SendMessage $0 0x2001 0 0x2B2B2B
FunctionEnd

; Läuft Falz noch, sind seine Dateien gesperrt. Erst freundlich beenden, dann fragen.
Function ${UN}CloseFalz
  ${Unless} ${FileExists} "$INSTDIR\${EXE}"
    Return
  ${EndUnless}
  Push $8
  Push $9
  again:
  StrCpy $8 0
  try:
  ClearErrors
  FileOpen $9 "$INSTDIR\${EXE}" a
  ${IfNot} ${Errors}
    FileClose $9
    Goto free
  ${EndIf}
  ${If} $8 == 0
    Exec '"$INSTDIR\${EXE}" --quit'
  ${EndIf}
  IntOp $8 $8 + 1
  ${If} $8 < 24
    Sleep 500
    Goto try
  ${EndIf}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Falz läuft noch. Beende es über das Symbol in der Taskleiste und versuche es dann noch einmal." /SD IDCANCEL IDRETRY again
  Pop $9
  Pop $8
  Abort
  free:
  Pop $9
  Pop $8
FunctionEnd
!macroend

!insertmacro Shell ""
!insertmacro Shell "un."

; ---------- Installieren ----------
Function .onInit
  StrCpy $WantDesk ${BST_CHECKED}
  StrCpy $Launch 0
FunctionEnd

Function SetupShow
  File "/oname=$PLUGINSDIR\b_install.bmp" "${ART}/b_install.bmp"
  File "/oname=$PLUGINSDIR\b_start.bmp" "${ART}/b_start.bmp"
  nsDialogs::Create 1018
  Pop $Dialog
  SetCtlColors $Dialog 0xF2F2F2 0x000000
  !insertmacro Text 64 2 432 20 0xF2F2F2 "Speicherort"
  ${NSD_CreateText} 64 26 332 28 "$INSTDIR"
  Pop $DirBox
  SetCtlColors $DirBox 0xF2F2F2 0x161616
  !insertmacro Theme $DirBox "DarkMode_CFD"
  ${NSD_CreateButton} 404 26 92 28 "Ändern …"
  Pop $1
  SetCtlColors $1 0xF2F2F2 0x161616
  !insertmacro Theme $1 "DarkMode_Explorer"
  ${NSD_OnClick} $1 Browse
  ${NSD_CreateCheckbox} 64 70 18 18 ""
  Pop $DeskBox
  SetCtlColors $DeskBox 0xF2F2F2 0x000000
  !insertmacro Theme $DeskBox "DarkMode_Explorer"
  ${NSD_SetState} $DeskBox $WantDesk
  !insertmacro Text 88 70 408 20 0xF2F2F2 "Verknüpfung auf dem Desktop"
  ${NSD_OnClick} $1 FlipDesktop
  !insertmacro Text 64 98 432 20 0xA6A6A6 "Falz ${VERSION} wird nur für dein Windows-Konto installiert."
  !insertmacro Pill b_install 134 Next
  nsDialogs::Show
  ${NSD_FreeImage} $Art
FunctionEnd

Function FlipDesktop
  Pop $0
  SendMessage $DeskBox ${BM_CLICK} 0 0
FunctionEnd

Function Browse
  Pop $0
  ${NSD_GetText} $DirBox $1
  nsDialogs::SelectFolderDialog "Wo soll Falz installiert werden?" "$1"
  Pop $1
  ${If} $1 != "error"
    ${GetFileName} "$1" $2
    ${If} $2 != "Falz"
      StrCpy $2 $1 1 -1
      ${If} $2 == "\"
        StrCpy $1 "$1Falz"
      ${Else}
        StrCpy $1 "$1\Falz"
      ${EndIf}
    ${EndIf}
    ${NSD_SetText} $DirBox "$1"
  ${EndIf}
FunctionEnd

Function SetupLeave
  ${NSD_GetState} $DeskBox $WantDesk
  ${NSD_GetText} $DirBox $1
  trim:
  StrCpy $2 $1 1 -1
  ${If} $2 == "\"
    StrCpy $1 $1 -1
    Goto trim
  ${EndIf}
  StrCpy $2 $1 1 1
  ${If} $2 != ":"
    MessageBox MB_OK|MB_ICONEXCLAMATION "Gib einen vollständigen Pfad an, zum Beispiel C:\Programme\Falz."
    Abort
  ${EndIf}
  ; Immer ein eigener Ordner: Beim Entfernen wird er komplett gelöscht.
  ${GetFileName} "$1" $2
  ${If} $2 != "Falz"
    StrCpy $1 "$1\Falz"
  ${EndIf}
  ${DirState} "$1" $2
  ${If} $2 == 1
  ${AndIfNot} ${FileExists} "$1\${EXE}"
    MessageBox MB_OK|MB_ICONEXCLAMATION "In diesem Ordner liegen schon andere Dateien:$\r$\n$1$\r$\n$\r$\nWähle bitte einen anderen."
    Abort
  ${EndIf}
  ClearErrors
  CreateDirectory "$1"
  FileOpen $2 "$1\schreibtest.tmp" w
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "Hier darf Falz nicht schreiben. Wähle bitte einen Ordner, der dir gehört."
    Abort
  ${EndIf}
  FileClose $2
  Delete "$1\schreibtest.tmp"
  StrCpy $INSTDIR $1
FunctionEnd

Section
  SetDetailsPrint textonly
  DetailPrint "Falz wird installiert …"
  SetDetailsPrint none
  Call CloseFalz
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  SetOutPath "$INSTDIR"
  SetCompress off
  File "/oname=$PLUGINSDIR\app.7z" "${APP_64}"
  SetCompress auto
  Nsis7z::Extract "$PLUGINSDIR\app.7z"
  ${Unless} ${FileExists} "$INSTDIR\${EXE}"
    MessageBox MB_OK|MB_ICONSTOP "Falz konnte nicht entpackt werden. Ist noch genug Speicherplatz frei?" /SD IDOK
    Abort
  ${EndUnless}
  WriteUninstaller "$INSTDIR\Falz entfernen.exe"

  CreateShortCut "$SMPROGRAMS\Falz.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  WinShell::SetLnkAUMI "$SMPROGRAMS\Falz.lnk" "${AUMID}"
  ${If} $WantDesk == ${BST_CHECKED}
    CreateShortCut "$DESKTOP\Falz.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
    WinShell::SetLnkAUMI "$DESKTOP\Falz.lnk" "${AUMID}"
  ${EndIf}

  ${GetSize} "$INSTDIR" "/S=0K" $1 $2 $3
  IntFmt $1 "0x%08X" $1
  WriteRegStr HKCU "Software\Falz" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Falz"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Falz entfernen.exe"'
  WriteRegStr HKCU "${UNKEY}" "QuietUninstallString" '"$INSTDIR\Falz entfernen.exe" /S'
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" "$1"
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd

Function DoneShow
  nsDialogs::Create 1018
  Pop $Dialog
  SetCtlColors $Dialog 0xF2F2F2 0x000000
  !insertmacro Text 64 14 432 22 0xF2F2F2 "Fertig. Falz ist installiert."
  !insertmacro Pill b_start 60 StartNow
  !insertmacro Text 64 124 432 22 0x9EC1FF "Schließen, ohne zu starten"
  ${NSD_OnClick} $1 Next
  nsDialogs::Show
  ${NSD_FreeImage} $Art
FunctionEnd

Function StartNow
  StrCpy $Launch 1
  Call Next
FunctionEnd

Function DoneLeave
  ${If} $Launch == 1
    SetOutPath "$INSTDIR"
    Exec '"$INSTDIR\${EXE}"'
  ${EndIf}
FunctionEnd

; ---------- Entfernen ----------
Function un.onInit
  StrCpy $WipeData ${BST_UNCHECKED}
FunctionEnd

Function un.AskShow
  File "/oname=$PLUGINSDIR\b_remove.bmp" "${ART}/b_remove.bmp"
  nsDialogs::Create 1018
  Pop $Dialog
  SetCtlColors $Dialog 0xF2F2F2 0x000000
  !insertmacro Text 64 4 432 22 0xF2F2F2 "Falz von diesem Rechner entfernen?"
  !insertmacro Text 64 28 432 22 0xA6A6A6 "Deine Mails beim Anbieter bleiben unberührt."
  ${NSD_CreateCheckbox} 64 70 18 18 ""
  Pop $DataBox
  SetCtlColors $DataBox 0xF2F2F2 0x000000
  !insertmacro Theme $DataBox "DarkMode_Explorer"
  !insertmacro Text 88 70 408 20 0xF2F2F2 "Auch Konten, Einstellungen und geplante Mails löschen"
  ${NSD_OnClick} $1 un.FlipData
  !insertmacro Pill b_remove 134 un.Next
  nsDialogs::Show
  ${NSD_FreeImage} $Art
FunctionEnd

Function un.FlipData
  Pop $0
  SendMessage $DataBox ${BM_CLICK} 0 0
FunctionEnd

Function un.AskLeave
  ${NSD_GetState} $DataBox $WipeData
FunctionEnd

Section Uninstall
  SetDetailsPrint textonly
  DetailPrint "Falz wird entfernt …"
  SetDetailsPrint none
  ${Unless} ${FileExists} "$INSTDIR\${EXE}"
    MessageBox MB_OK|MB_ICONSTOP "In diesem Ordner liegt kein Falz." /SD IDOK
    Abort
  ${EndUnless}
  Call un.CloseFalz
  SetOutPath "$TEMP"
  RMDir /r "$INSTDIR"
  Delete "$SMPROGRAMS\Falz.lnk"
  Delete "$DESKTOP\Falz.lnk"
  DeleteRegKey HKCU "${UNKEY}"
  DeleteRegKey HKCU "Software\Falz"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${AUMID}"
  ${If} $WipeData == ${BST_CHECKED}
    RMDir /r "$APPDATA\Falz"
  ${EndIf}
SectionEnd

Function un.DoneShow
  nsDialogs::Create 1018
  Pop $Dialog
  SetCtlColors $Dialog 0xF2F2F2 0x000000
  !insertmacro Text 64 14 432 22 0xF2F2F2 "Falz wurde entfernt."
  !insertmacro Pill b_close 60 un.Next
  nsDialogs::Show
  ${NSD_FreeImage} $Art
FunctionEnd
