@rem /**
@rem  * Copies the packaged frontend and optional themes into the current Windows profile.
@rem  * Uses Windows PowerShell for file checks and copies. T3 Code handles activation.
@rem  */
@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "THREADWALL_FILES=%~dp0Files"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$files = $env:THREADWALL_FILES;" ^
  "$homeDir = if ($env:T3CODE_HOME) { $env:T3CODE_HOME } else { Join-Path $env:USERPROFILE '.t3' };" ^
  "$data = Join-Path $homeDir 'userdata'; $themes = Join-Path $data 'themes';" ^
  "$base = Join-Path $env:LOCALAPPDATA 'Threadwall'; $target = Join-Path $base '@VERSION@';" ^
  "$stage = $null; $tempFile = $null;" ^
  "function checkFolder($path) {" ^
  "  if (Test-Path -LiteralPath $path) {" ^
  "    $item = Get-Item -Force -LiteralPath $path;" ^
  "    if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw ('Check the destination: ' + $path) }" ^
  "  }" ^
  "}" ^
  "function checkFiles($root, $lines) {" ^
  "  foreach ($line in $lines) {" ^
  "    $hash, $relative = $line -split '  ',2;" ^
  "    $file = Join-Path $root $relative;" ^
  "    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $hash) { throw ('Different or incomplete file: ' + $file) }" ^
  "  }" ^
  "}" ^
  "try {" ^
  "  if (!(Test-Path -LiteralPath $data -PathType Container)) { throw 'Open T3 Code once, then run Install Threadwall again.' }" ^
  "  checkFolder $base; checkFolder $target; checkFolder $themes;" ^
  "  $list = Get-Content -LiteralPath (Join-Path $files 'SHA256SUMS') -Encoding UTF8;" ^
  "  if (!$list -or !(Test-Path -LiteralPath (Join-Path $files 'Frontend\index.html'))) { throw 'Extract the whole ZIP first.' }" ^
  "  $all = Get-ChildItem -LiteralPath $files -Recurse -Force;" ^
  "  if ($all | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint }) { throw 'Unexpected link in download.' }" ^
  "  if (@($all | Where-Object { !$_.PSIsContainer -and $_.Name -ne 'SHA256SUMS' }).Count -ne $list.Count) { throw 'Extract a fresh ZIP.' }" ^
  "  checkFiles $files $list;" ^
  "  if (Test-Path -LiteralPath $target) {" ^
  "    $front = $list -match '  Frontend/' -replace '  Frontend/', '  ';" ^
  "    checkFiles $target $front;" ^
  "  } else {" ^
  "    [IO.Directory]::CreateDirectory($base) | Out-Null;" ^
  "    $stage = Join-Path $base ([IO.Path]::GetRandomFileName());" ^
  "    Copy-Item -LiteralPath (Join-Path $files 'Frontend') -Destination $stage -Recurse -Force;" ^
  "    [IO.Directory]::Move($stage, $target); $stage = $null;" ^
  "  }" ^
  "  [IO.Directory]::CreateDirectory($themes) | Out-Null;" ^
  "  foreach ($name in 'threadwall-spaceship.json','threadwall-terminal.json','threadwall-earth.json') {" ^
  "    $file = Join-Path $themes $name;" ^
  "    if (Test-Path -LiteralPath $file) { Write-Host ('Kept ' + $name); continue }" ^
  "    $tempFile = Join-Path $themes ([IO.Path]::GetRandomFileName());" ^
  "    [IO.File]::Copy((Join-Path $files ('Themes\' + $name)), $tempFile);" ^
  "    [IO.File]::Move($tempFile, $file); $tempFile = $null;" ^
  "  }" ^
  "  Write-Host 'Threadwall @VERSION@ is ready.';" ^
  "  Write-Host 'In T3 Code, choose View > Use Custom Frontend, then Trust and Use:';" ^
  "  Write-Host $target; Write-Host 'Optional themes are in Settings > Appearance.';" ^
  "} catch { Write-Host $_.Exception.Message; exit 1 } finally {" ^
  "  if ($tempFile -and [IO.File]::Exists($tempFile)) { [IO.File]::Delete($tempFile) }" ^
  "  if ($stage -and [IO.Directory]::Exists($stage)) { [IO.Directory]::Delete($stage, $true) }" ^
  "}"
set "result=%errorlevel%"
pause
exit /b %result%
