#define MyAppName "Aqlli Jadval"
#define MyAppVersion "0.1.15"
#define MyAppPublisher "EduFlow"
#define MyAppExeName "eduflow-desktop.exe"
#define MyAppIcon "apps\desktop\src-tauri\icons\icon.ico"
#define MyOutputDir "target\release\bundle\inno"

[Setup]
; Ushbu AppId dasturingiz uchun yagona (unik) bo'lishi kerak.
AppId={{8B8497C1-AE35-4F8A-A2F7-C1AB1301F29B}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DisableProgramGroupPage=yes
; O'rnatuvchi (Setup) fayl qayerga saqlanishi:
OutputDir={#MyOutputDir}
OutputBaseFilename=Aqlli_Jadval_Setup
SetupIconFile={#MyAppIcon}
Compression=lzma
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\{#MyAppExeName}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; Asosiy EXE fayl
Source: "target\release\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
