' Slice GCD FNF Launcher - ejecuta PowerShell oculto sin ventana negra
Dim shell, fso, scriptDir, psPath, arg, cmd
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psPath = scriptDir & "\SliceGCD-Launcher.ps1"
arg = ""
If WScript.Arguments.Count > 0 Then
  arg = WScript.Arguments(0)
End If
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psPath & """ """ & Replace(arg, """", """""") & """"
shell.Run cmd, 0, False
