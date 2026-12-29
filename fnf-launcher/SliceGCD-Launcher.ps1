# Slice GCD V0.9.1 B2 - Lanzador FNF (v0.8.7 y Preview 5)
# Invocado desde protocolo slicegcd://play?file=...&song=...&diff=...&var=...&ver=...
param(
  [Parameter(Position = 0)]
  [string]$UriArg = ""
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$logPath = Join-Path $scriptDir "last-launch.log"

function Write-Log([string]$msg) {
  $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  Add-Content -LiteralPath $logPath -Value "[$ts] $msg" -Encoding UTF8 -ErrorAction SilentlyContinue
}

function Ensure-Dir([string]$dirPath) {
  if (-not [System.IO.Directory]::Exists($dirPath)) {
    [System.IO.Directory]::CreateDirectory($dirPath) | Out-Null
  }
}

Set-Content -LiteralPath $logPath -Value "=== Slice GCD FNF Launcher ===" -Encoding UTF8 -ErrorAction SilentlyContinue
Write-Log "Arg: $UriArg"

$modDir = ""
$useP5 = $false
$enabledPath = ""
$addedToEnabled = $false
$modName = "slicegcd-test"
$stageDir = ""

try {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  Add-Type -AssemblyName System.Web

  # 1. Parsear parametros de slicegcd://
  $qFile = ""
  $qSong = ""
  $qDiff = "normal"
  $qVar  = "default"
  $qVer  = "v087"

  if ($UriArg -match '^slicegcd://') {
    $u = [System.Uri]$UriArg
    $qs = [System.Web.HttpUtility]::ParseQueryString($u.Query)
    if ($qs["file"]) { $qFile = [string]$qs["file"] }
    if ($qs["song"]) { $qSong = [string]$qs["song"] }
    if ($qs["diff"]) { $qDiff = [string]$qs["diff"] }
    if ($qs["var"])  { $qVar  = [string]$qs["var"] }
    if ($qs["ver"])  { $qVer  = [string]$qs["ver"] }
  } elseif ($UriArg -and [System.IO.File]::Exists($UriArg)) {
    $qFile = $UriArg
  }

  # 2. Localizar el paquete .zip en Descargas (esperando hasta 20s si el navegador aun lo escribe)
  $downloadsDir = Join-Path $env:USERPROFILE "Downloads"
  $zipPath = ""

  if ($qFile -and [System.IO.File]::Exists($qFile)) {
    $zipPath = $qFile
  } else {
    $safeName = if ($qFile) { [System.IO.Path]::GetFileName($qFile) } else { "" }
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline) {
      if ($safeName) {
        $cand = Join-Path $downloadsDir $safeName
        if ([System.IO.File]::Exists($cand)) {
          $zipPath = $cand
          break
        }
      }
      $latest = Get-ChildItem -LiteralPath $downloadsDir -Filter "slicegcd-test-*.zip" -File -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -gt (Get-Date).AddMinutes(-3) } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
      if ($latest) {
        $zipPath = $latest.FullName
        break
      }
      Start-Sleep -Milliseconds 250
    }
  }

  if (-not $zipPath -or -not [System.IO.File]::Exists($zipPath)) {
    Write-Log "ERROR: No se encontro el paquete slicegcd-test-*.zip en $downloadsDir"
    exit 1
  }

  # Esperar a que termine de escribirse (sin lock del navegador)
  $lockDeadline = (Get-Date).AddSeconds(10)
  while ((Get-Date) -lt $lockDeadline) {
    try {
      $fs = [System.IO.File]::Open($zipPath, 'Open', 'Read', 'None')
      $fs.Close()
      break
    } catch {
      Start-Sleep -Milliseconds 200
    }
  }
  Write-Log "Paquete encontrado: $zipPath"

  # 3. Extraer a carpeta temporal de staging
  $stageDir = Join-Path $env:TEMP ("slicegcd-stage-" + $PID + "-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
  Ensure-Dir $stageDir
  [System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $stageDir)

  $launchJsonPath = Join-Path $stageDir "slicegcd-launch.json"
  $songId = $qSong
  $diff = $qDiff
  $variation = $qVar
  $instId = ""
  $targetVer = $qVer

  if ([System.IO.File]::Exists($launchJsonPath)) {
    $cfg = Get-Content -LiteralPath $launchJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($cfg.songId)       { $songId = [string]$cfg.songId }
    if ($cfg.difficulty)   { $diff = [string]$cfg.difficulty }
    if ($cfg.variation)    { $variation = [string]$cfg.variation }
    if ($cfg.instrumental) { $instId = [string]$cfg.instrumental }
    if ($cfg.version)      { $targetVer = [string]$cfg.version }
  }

  if (-not $songId) { $songId = "test-song" }
  if (-not $diff) { $diff = "normal" }
  if (-not $variation) { $variation = "default" }
  Write-Log "Song=$songId Diff=$diff Var=$variation Inst=$instId RequestedVer=$targetVer"

  # 4. Resolver instalacion de FNF (v0.8.7 vs Preview 5, con fallback automatico)
  $v087Dir = "C:\Users\Windows\Downloads\funkin-windows-64bit"
  $p5Dir   = "C:\Users\Windows\Downloads\[WINDOWS] Public Playtest Build (v0.9 Feature Preview #5)"

  $cfgPathsFile = Join-Path $scriptDir "fnf-paths.json"
  if ([System.IO.File]::Exists($cfgPathsFile)) {
    try {
      $pcfg = Get-Content -LiteralPath $cfgPathsFile -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($pcfg.v087) { $v087Dir = [string]$pcfg.v087 }
      if ($pcfg.preview5) { $p5Dir = [string]$pcfg.preview5 }
    } catch {}
  }

  $hasV087 = [System.IO.File]::Exists((Join-Path $v087Dir "Funkin.exe"))
  $hasP5   = [System.IO.File]::Exists((Join-Path $p5Dir "Funkin.exe"))

  $fnfDir = ""
  if ($targetVer -eq "preview5") {
    if ($hasP5) { $useP5 = $true; $fnfDir = $p5Dir }
    elseif ($hasV087) { $useP5 = $false; $fnfDir = $v087Dir }
  } else {
    if ($hasV087) { $useP5 = $false; $fnfDir = $v087Dir }
    elseif ($hasP5) { $useP5 = $true; $fnfDir = $p5Dir }
  }

  if (-not $fnfDir) {
    Write-Log "ERROR: No se encontro Funkin.exe en v0.8.7 ni en Preview 5."
    exit 2
  }
  $verLabel = if ($useP5) { "Preview 5" } else { "v0.8.7" }
  Write-Log "Usando FNF ($verLabel): $fnfDir"

  # 5. Construir mod Polymod en mods/slicegcd-test (usando .NET IO para soportar corchetes [WINDOWS])
  $modsDir = Join-Path $fnfDir "mods"
  Ensure-Dir $modsDir
  $modDir = Join-Path $modsDir $modName
  if ([System.IO.Directory]::Exists($modDir)) {
    [System.IO.Directory]::Delete($modDir, $true)
  }
  Ensure-Dir $modDir

  # Copiar assets extra del mod (si vienen en mod_assets/)
  $modAssetsSrc = Join-Path $stageDir "mod_assets"
  if ([System.IO.Directory]::Exists($modAssetsSrc)) {
    # Compatibilidad con paquetes anteriores que conservaban la carpeta contenedora del mod.
    $rootMeta = @(Get-ChildItem -LiteralPath $modAssetsSrc -Recurse -File -Filter "_polymod_meta.json" | Sort-Object { $_.FullName.Length })
    if ($rootMeta.Count -gt 0) {
      $modAssetsSrc = $rootMeta[0].DirectoryName
    } else {
      $nested = @(Get-ChildItem -LiteralPath $modAssetsSrc -Force)
      while ($nested.Count -eq 1 -and $nested[0].PSIsContainer) {
        $n = $nested[0].Name
        if ($n -match '^(gameplay|ui|data|images|scripts|songs|sounds|music|videos|fonts|shaders|shared|preload|tutorial|week[0-9]+|weekend[0-9]+|_merge|_append|_prepend|_replace)$') { break }
        $inner = @(Get-ChildItem -LiteralPath $nested[0].FullName -Force)
        if ($inner | Where-Object { $_.Name -match '^(images|sounds|music|data)$' }) { break }
        $canUnwrap = $false
        $check = $inner
        $depth = 0
        while ($check.Count -gt 0 -and $depth -lt 5) {
          if ($check | Where-Object { $_.PSIsContainer -and $_.Name -match '^(gameplay|ui|data|images|scripts|songs|shared|week[0-9]+)$' }) { $canUnwrap = $true; break }
          if ($check.Count -ne 1 -or -not $check[0].PSIsContainer) { break }
          $check = @(Get-ChildItem -LiteralPath $check[0].FullName -Force)
          $depth++
        }
        if (-not $canUnwrap) { break }
        $modAssetsSrc = $nested[0].FullName
        $nested = @(Get-ChildItem -LiteralPath $modAssetsSrc -Force)
      }
    }
    Get-ChildItem -LiteralPath $modAssetsSrc -Recurse -File | ForEach-Object {
      $rel = $_.FullName.Substring($modAssetsSrc.Length).TrimStart('\', '/')
      if ($rel -ieq "_polymod_meta.json") { return }
      $dest = Join-Path $modDir $rel
      Ensure-Dir (Split-Path -Parent $dest)
      [System.IO.File]::Copy($_.FullName, $dest, $true)
    }
  }

  # Copiar archivos de la song (chart, metadata, Inst, Voices) en la ruta de cada version
  $songSrc = Join-Path $stageDir "song"
  if ($useP5) {
    $songDest = Join-Path $modDir ("gameplay\songs\" + $songId)
    Ensure-Dir $songDest
    if ([System.IO.Directory]::Exists($songSrc)) {
      Get-ChildItem -LiteralPath $songSrc -File | ForEach-Object {
        if ($_.Name -ieq "manifest.json") { return }
        [System.IO.File]::Copy($_.FullName, (Join-Path $songDest $_.Name), $true)
      }
    }
  } else {
    $dataSongDest = Join-Path $modDir ("data\songs\" + $songId)
    $audioSongDest = Join-Path $modDir ("songs\" + $songId)
    Ensure-Dir $dataSongDest
    Ensure-Dir $audioSongDest
    if ([System.IO.Directory]::Exists($songSrc)) {
      Get-ChildItem -LiteralPath $songSrc -File | ForEach-Object {
        if ($_.Name -ieq "manifest.json") { return }
        if ($_.Extension -ieq ".json") {
          [System.IO.File]::Copy($_.FullName, (Join-Path $dataSongDest $_.Name), $true)
        } else {
          [System.IO.File]::Copy($_.FullName, (Join-Path $audioSongDest $_.Name), $true)
        }
      }
    }
  }

  # Escribir _polymod_meta.json con api_version correcta
  $apiVer = if ($useP5) { "0.9.0" } else { "0.8.7" }
  $metaObj = [ordered]@{
    title = "Slice GCD Test"
    description = "Prueba temporal generada desde Slice GCD"
    author = "Slice GCD"
    api_version = $apiVer
    mod_version = "1.0.0"
    license = "Apache-2.0"
  }
  $metaJson = $metaObj | ConvertTo-Json -Depth 4
  [System.IO.File]::WriteAllText((Join-Path $modDir "_polymod_meta.json"), $metaJson, (New-Object System.Text.UTF8Encoding($false)))

  # Escapar strings para HScript
  function Esc-Hx([string]$s) {
    return ($s -replace '\\', '\\\\' -replace '"', '\"')
  }
  $hxSong = Esc-Hx $songId
  $hxDiff = Esc-Hx $diff
  $hxVar  = Esc-Hx $variation
  $hxInst = Esc-Hx $instId

  if ($useP5) {
    $hxcDir = Join-Path $modDir "gameplay\scripts\modules"
    Ensure-Dir $hxcDir
    $hxcCode = @"
import flixel.FlxG;
import funkin.modding.module.Module;
import funkin.modding.events.StateChangeScriptEvent;
import funkin.ui.title.TitleState;
import funkin.data.song.SongRegistry;
import funkin.play.PlayStatePlaylist;
import funkin.ui.transition.Transition;

class SliceGCDAutoLaunch extends Module
{
  var launched:Bool = false;

  public function new()
  {
    super('SliceGCDAutoLaunch', 1);
  }

  public override function onStateChangeEnd(event:StateChangeScriptEvent):Void
  {
    super.onStateChangeEnd(event);
    if (launched) return;
    if (Std.isOfType(event.targetState, TitleState))
    {
      launched = true;
      var songId:String = "$hxSong";
      var diff:String = "$hxDiff";
      var variation:String = "$hxVar";
      var instId:String = "$hxInst";

      var targetSong = SongRegistry.instance.fetchEntry(songId, { variation: variation });
      if (targetSong == null) targetSong = SongRegistry.instance.fetchEntry(songId);
      if (targetSong == null)
      {
        trace('[SliceGCD] Song not found: ' + songId);
        return;
      }

      PlayStatePlaylist.isStoryMode = false;
      var params:Dynamic = {
        targetSong: targetSong,
        targetDifficulty: diff,
        targetVariation: variation,
        practiceMode: false,
        minimalMode: false,
        botPlayMode: false
      };
      if (instId != "") params.targetInstrumental = instId;
      Transition.openPlayState(params, { shouldStopMusic: true }, false, false);
    }
  }
}
"@
    [System.IO.File]::WriteAllText((Join-Path $hxcDir "SliceGCDAutoLaunch.hxc"), $hxcCode, (New-Object System.Text.UTF8Encoding($false)))
  } else {
    $hxcDir = Join-Path $modDir "scripts\modules"
    Ensure-Dir $hxcDir
    $hxcCode = @"
import flixel.FlxG;
import funkin.modding.module.Module;
import funkin.modding.events.StateChangeScriptEvent;
import funkin.ui.title.TitleState;
import funkin.data.song.SongRegistry;
import funkin.play.PlayStatePlaylist;
import funkin.ui.transition.LoadingState;

class SliceGCDAutoLaunch extends Module
{
  var launched:Bool = false;

  public function new()
  {
    super('SliceGCDAutoLaunch', 1);
  }

  public override function onStateChangeEnd(event:StateChangeScriptEvent):Void
  {
    super.onStateChangeEnd(event);
    if (launched) return;
    if (Std.isOfType(event.targetState, TitleState))
    {
      launched = true;
      var songId:String = "$hxSong";
      var diff:String = "$hxDiff";
      var variation:String = "$hxVar";
      var instId:String = "$hxInst";

      var targetSong = SongRegistry.instance.fetchEntry(songId, { variation: variation });
      if (targetSong == null) targetSong = SongRegistry.instance.fetchEntry(songId);
      if (targetSong == null)
      {
        trace('[SliceGCD] Song not found: ' + songId);
        return;
      }

      PlayStatePlaylist.isStoryMode = false;
      var params:Dynamic = {
        targetSong: targetSong,
        targetDifficulty: diff,
        targetVariation: variation,
        practiceMode: false,
        minimalMode: false,
        botPlayMode: false
      };
      if (instId != "") params.targetInstrumental = instId;
      LoadingState.loadPlayState(params, true);
    }
  }
}
"@
    [System.IO.File]::WriteAllText((Join-Path $hxcDir "SliceGCDAutoLaunch.hxc"), $hxcCode, (New-Object System.Text.UTF8Encoding($false)))
  }

  # En Preview 5, asegurar que slicegcd-test este habilitado en mods/enabled.txt
  $enabledPath = Join-Path $modsDir "enabled.txt"
  if ($useP5) {
    $lines = @()
    if ([System.IO.File]::Exists($enabledPath)) {
      $lines = @(Get-Content -LiteralPath $enabledPath -Encoding UTF8 | Where-Object { $_.Trim() -ne "" })
    }
    if (-not ($lines -contains $modName)) {
      $lines += $modName
      [System.IO.File]::WriteAllLines($enabledPath, $lines, (New-Object System.Text.UTF8Encoding($false)))
      $addedToEnabled = $true
    }
  }

  # Limpiar staging y el zip temporal descargado (solo si era slicegcd-test-*.zip en Downloads)
  if ($stageDir -and [System.IO.Directory]::Exists($stageDir)) {
    [System.IO.Directory]::Delete($stageDir, $true)
    $stageDir = ""
  }
  if ($zipPath -like (Join-Path $downloadsDir "slicegcd-test-*.zip")) {
    try { [System.IO.File]::Delete($zipPath) } catch {}
  }

  # 6. Lanzar Funkin.exe con ProcessStartInfo (sin expandir corchetes [WINDOWS]) y limpiar al salir
  $exePath = Join-Path $fnfDir "Funkin.exe"
  Write-Log "Iniciando: $exePath"
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $exePath
  $psi.WorkingDirectory = $fnfDir
  $psi.UseShellExecute = $true
  $proc = [System.Diagnostics.Process]::Start($psi)
  if ($proc) {
    $proc.WaitForExit()
    Write-Log "Funkin.exe cerrado (exit=$($proc.ExitCode)). Limpiando mod temporal..."
  }
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
  exit 1
} finally {
  if ($stageDir -and [System.IO.Directory]::Exists($stageDir)) {
    try { [System.IO.Directory]::Delete($stageDir, $true) } catch {}
  }
  if ($modDir -and [System.IO.Directory]::Exists($modDir)) {
    Start-Sleep -Milliseconds 300
    try { [System.IO.Directory]::Delete($modDir, $true) } catch {}
  }
  if ($useP5 -and $addedToEnabled -and $enabledPath -and [System.IO.File]::Exists($enabledPath)) {
    try {
      $cleanLines = @(Get-Content -LiteralPath $enabledPath -Encoding UTF8 | Where-Object { $_.Trim() -ne "" -and $_.Trim() -ne $modName })
      [System.IO.File]::WriteAllLines($enabledPath, $cleanLines, (New-Object System.Text.UTF8Encoding($false)))
    } catch {}
  }
  Write-Log "Limpieza completada."
}
