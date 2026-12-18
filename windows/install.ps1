# install.ps1 - installs Clyp on this PC in one go (run by "Install Clyp.cmd").
# 1. Copies Clyp to %USERPROFILE%\Clyp (CLYP_INSTALL_DIR to change). An older one is moved aside, never deleted; the
#    creator's answers, projects and keys move over.  2. Unblocks the bundled programs and makes their command shims.
# 3. Makes the folder run from where it sits, and sets up the picture search (offline).  4. Claude Code (Anthropic's
#    Windows installer) if missing, and Clyp's own Git Bash for its Bash tool when the PC has none.  5. Desktop shortcut.
$ErrorActionPreference = "Stop"
function Say($m) { Write-Host $m }
function Fail($m) { Write-Host "FAILED: $m" -ForegroundColor Red; exit 1 }
$Src = Split-Path -Parent $MyInvocation.MyCommand.Path
$Dest = if ($env:CLYP_INSTALL_DIR) { $env:CLYP_INSTALL_DIR } else { Join-Path $env:USERPROFILE "Clyp" }

if ($PSVersionTable.PSVersion.Major -ge 6 -and -not $IsWindows) { Fail "this is the Windows copy of Clyp. On a Mac, use the Mac zip and run: bash install.sh" }
$v = [Environment]::OSVersion.Version
if ($v.Major -lt 10 -or $v.Build -lt 17763) { Fail "Clyp needs Windows 10 (version 1809) or newer, or Windows 11." }
if (-not [Environment]::Is64BitOperatingSystem) { Fail "Clyp needs 64-bit Windows." }
if (-not (Test-Path "$Src\runtime\python\python.exe")) { Fail "this folder isn't a whole Clyp for Windows (runtime missing). Unzip the zip again." }

# 1. Clyp's own folder
$Old = ""
if ((Resolve-Path $Src).Path.TrimEnd('\') -ne $Dest.TrimEnd('\')) {
  if (Test-Path $Dest) {
    $Old = "$Dest-old-" + (Get-Date -Format "yyyyMMdd-HHmmss")
    Say "Moving your older Clyp aside to $Old ..."
    try { Rename-Item $Dest $Old } catch { Fail "couldn't move the older $Dest aside (close Clyp and any window open in it, then try again)." }
  }
  Say "Copying Clyp to $Dest (a few minutes) ..."
  robocopy "$Src" "$Dest" /E /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
  if ($LASTEXITCODE -ge 8) { Fail "couldn't copy Clyp to $Dest." }
  if ($Old) {
    foreach ($k in ".claude\creator-profile", ".studio-data", ".secrets") {
      if (Test-Path "$Old\$k") {
        if (Test-Path "$Dest\$k") { Remove-Item "$Dest\$k" -Recurse -Force }
        New-Item -ItemType Directory -Force (Split-Path "$Dest\$k") | Out-Null
        Move-Item "$Old\$k" "$Dest\$k"
      }
    }
  }
}
Set-Location $Dest

# 2. A zip from a browser marks every file "from the internet"; clear it so Windows runs the bundled programs.
Say "Unblocking Clyp's programs ..."
Get-ChildItem $Dest -Recurse -File -Include *.exe,*.dll,*.pyd,*.node,*.cmd,*.ps1 -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue
& "$Dest\runtime\python\python.exe" "$Dest\runtime\lib\win\make_shims.py"
if ($LASTEXITCODE -ne 0) { Fail "couldn't make Clyp's command shims." }

# 3. Run from here + picture search, in Clyp's own Git Bash
$Bash = "$Dest\runtime\git\bin\bash.exe"
$env:CHERE_INVOKING = "1"   # Git Bash stays in this folder (no quoted bash lines: Windows PowerShell 5.1 breaks inner quotes)
& $Bash -l install-steps.sh localize
if ($LASTEXITCODE -ne 0) { Fail "couldn't set Clyp up in $Dest." }
Say "Setting up the picture search (a few minutes the first time) ..."
& $Bash -l install-steps.sh brain
$Search = if ($LASTEXITCODE -eq 0) { "ready" } else { "failed" }
& $Bash -l install-steps.sh check | Out-Null
$Tools = if ($LASTEXITCODE -eq 0) { "ready" } else { "a check failed (run runtime\bin\clyp-runtime-check.cmd to see which)" }

# 4. Claude Code. Its Bash tool needs Git Bash: use the PC's own Git if it has one, else Clyp's.
$HasGit = (Get-Command git.exe -ErrorAction SilentlyContinue) -or (Test-Path "$env:ProgramFiles\Git\bin\bash.exe")
if (-not $HasGit -and -not [Environment]::GetEnvironmentVariable("CLAUDE_CODE_GIT_BASH_PATH", "User")) {
  [Environment]::SetEnvironmentVariable("CLAUDE_CODE_GIT_BASH_PATH", $Bash, "User"); $env:CLAUDE_CODE_GIT_BASH_PATH = $Bash
}
$Claude = "$env:USERPROFILE\.local\bin\claude.exe"
if (-not (Get-Command claude.exe -ErrorAction SilentlyContinue) -and -not (Test-Path $Claude)) {
  Say "Installing Claude Code's command line tool ..."
  try { Invoke-RestMethod https://claude.ai/install.ps1 | Invoke-Expression } catch { }
}
$ClaudeOk = (Get-Command claude.exe -ErrorAction SilentlyContinue) -or (Test-Path $Claude)

# 5. Desktop shortcut
try {
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "Clyp.lnk"))
  $s.TargetPath = "$Dest\Start Clyp.cmd"; $s.WorkingDirectory = $Dest; $s.Save()
} catch { }

Say ""
Say "Installed Clyp in $Dest"
if ($Old) { Say "Your older Clyp folder is kept at $Old (your answers and projects moved over)." }
Say "Tools: $Tools"
Say "Picture search: $Search"
if (-not $ClaudeOk) { Say "Still missing: Claude Code's command line tool didn't install. Check the internet connection and run Install Clyp again." }
Say ""
Say "NEXT:"
Say "1. In the Claude app's Code tab, start a new session and choose the Clyp folder ($Dest)."
Say "2. Say: Run creator setup"
Say "3. Say: Open Clyp   (or double-click Clyp on your Desktop)"
