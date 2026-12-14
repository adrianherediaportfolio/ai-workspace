Option Explicit
Dim shell, fs, folder, node, script, proc, url
Set shell = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
folder = fs.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = folder
node = shell.ExpandEnvironmentStrings("%ProgramFiles%\nodejs\node.exe")
script = fs.BuildPath(folder, "app.mjs")
If Not fs.FileExists(node) Or Not fs.FileExists(script) Then
 MsgBox "No se encuentra Node.js o app.mjs.", 48, "AI Workspace"
 WScript.Quit 1
End If
shell.Run Chr(34) & node & Chr(34) & " " & Chr(34) & script & Chr(34), 0, False

