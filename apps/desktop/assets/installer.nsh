; 内置安装页只检查子串；这里要求应用名称出现在目录的最后一级。
!macro customPageAfterChangeDir
  Page custom ensureInstallDirectory

  Function ensureInstallDirectory
    ${if} ${isUpdated}
      Abort
    ${endif}

    loop:
      StrCpy $0 $INSTDIR 1 -1
      ${if} $0 == "\"
      ${orif} $0 == "/"
        StrCpy $INSTDIR $INSTDIR -1
        Goto loop
      ${endif}

    ${GetFileName} "$INSTDIR" $0
    ${if} $0 != "${APP_FILENAME}"
      StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
    ${endif}
    Abort
  FunctionEnd
!macroend

; 仅由 NSIS 安装流程写入，用于区分安装版和直接解压的构建产物。
!macro customInstall
  FileOpen $0 "$INSTDIR\resources\print-studio-nsis" w
  IfErrors +3
  FileWrite $0 "nsis"
  FileClose $0
!macroend
