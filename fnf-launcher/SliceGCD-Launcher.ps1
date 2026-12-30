# Slice GCD V0.9.1 B2 - Lanzador FNF (v0.8.7 y Preview 5)
# Invocado desde protocolo slicegcd://play?file=...&song=...&diff=...&var=...&ver=...
param(
  [Parameter(Position = 0)]
  [string]$UriArg = "",
  [switch]$SoloPreparar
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

function Ruta-Segura([string]$base, [string]$rel) {
  $baseFull = [System.IO.Path]::GetFullPath($base).TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
  $rel = $rel.Replace('/', '\')
  $full = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($baseFull, $rel))
  if (-not $full.StartsWith($baseFull, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Ruta no valida en el paquete: $rel"
  }
  return $full
}

$dirsCreados = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
function Preparar-Destino([string]$dest) {
  $parent = [System.IO.Path]::GetDirectoryName($dest)
  if ($dirsCreados.Add($parent)) { Ensure-Dir $parent }
  if ([System.IO.File]::Exists($dest)) {
    $attr = [System.IO.File]::GetAttributes($dest)
    if (($attr -band [System.IO.FileAttributes]::ReadOnly) -ne 0) {
      [System.IO.File]::SetAttributes($dest, ($attr -band (-bnot [System.IO.FileAttributes]::ReadOnly)))
    }
  }
}

function Extraer-Entrada($entry, [string]$base, [string]$rel) {
  $dest = Ruta-Segura $base $rel
  Preparar-Destino $dest
  $inputStream = $entry.Open()
  try {
    $outputStream = [System.IO.File]::Create($dest)
    try { $inputStream.CopyTo($outputStream, 1048576) }
    finally { $outputStream.Dispose() }
  } finally { $inputStream.Dispose() }
}

function Ruta-ModCompleto([string]$rel) {
  $p = $rel.Replace('\', '/')
  if ($p -match '^assets/(gameplay/|ui/|data/|images/|scripts/|songs/|sounds/|music/|videos/|fonts/|shaders/|_merge/|_append/|[^/]+/(images|sounds|music|data|scripts)/)') {
    $p = $p.Substring(7)
  }
  if ($p -match '^(_merge|_append|_prepend|_replace)/(.+)$') {
    $pre = $Matches[1].ToLower() + "/"
    $p = $Matches[2]
    if ($p -match '^assets/(gameplay/|ui/|data/|images/|scripts/|songs/|sounds/|music/|videos/|fonts/|shaders/|_merge/|_append/|[^/]+/(images|sounds|music|data|scripts)/)') {
      $p = $p.Substring(7)
    }
    $p = $pre + $p
  }
  return $p
}

function Copiar-ArchivoMod([string]$src, [string]$base, [string]$rel) {
  $dest = Ruta-Segura $base $rel
  Preparar-Destino $dest
  [System.IO.File]::Copy($src, $dest, $true)
  $attr = [System.IO.File]::GetAttributes($dest)
  if (($attr -band [System.IO.FileAttributes]::ReadOnly) -ne 0) {
    [System.IO.File]::SetAttributes($dest, ($attr -band (-bnot [System.IO.FileAttributes]::ReadOnly)))
  }
}

function Subcarpetas([string]$dir) {
  if ($dir -and [System.IO.Directory]::Exists($dir)) {
    try { foreach ($d in [System.IO.Directory]::GetDirectories($dir)) { $d } } catch {}
  }
}

function Buscar-Preview5([string[]]$bases) {
  foreach ($base in $bases) {
    $exacto = [System.IO.Path]::Combine($base, "[WINDOWS] Public Playtest Build (v0.9 Feature Preview #5)")
    if ([System.IO.File]::Exists([System.IO.Path]::Combine($exacto, "Funkin.exe"))) { return $exacto }
  }
  foreach ($base in $bases) {
    foreach ($d in @(Subcarpetas $base)) {
      if ([System.IO.Path]::GetFileName($d) -match '(?i)preview[\s_#-]*5') {
        if ([System.IO.File]::Exists([System.IO.Path]::Combine($d, "Funkin.exe"))) { return $d }
        foreach ($sub in @(Subcarpetas $d)) {
          if ([System.IO.File]::Exists([System.IO.Path]::Combine($sub, "Funkin.exe"))) { return $sub }
        }
      }
    }
  }
  return ""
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
  $esCompleto = $false
  $archivoZip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
  try {
    $entradaCfg = $archivoZip.GetEntry("slicegcd-launch.json")
    if ($entradaCfg) {
      $lectorCfg = New-Object System.IO.StreamReader($entradaCfg.Open(), [System.Text.Encoding]::UTF8)
      try { $cfgInicial = $lectorCfg.ReadToEnd() | ConvertFrom-Json }
      finally { $lectorCfg.Dispose() }
      if ($cfgInicial.modCompleto) { $esCompleto = $true }
    }
    if ($esCompleto) {
      # El mod completo se extraera directamente a su destino, sin una copia temporal adicional.
      foreach ($entry in $archivoZip.Entries) {
        $n = $entry.FullName.Replace('\', '/')
        if ($n.StartsWith("mod_completo/") -or $n.EndsWith("/")) { continue }
        Extraer-Entrada $entry $stageDir $n
      }
    }
  } finally {
    $archivoZip.Dispose()
  }
  if (-not $esCompleto) {
    [System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $stageDir)
  }

  $launchJsonPath = Join-Path $stageDir "slicegcd-launch.json"
  $cfg = $null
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
  $p5Dir   = "C:\Users\Windows\Downloads\Project Grok Bot\[WINDOWS] Public Playtest Build (v0.9 Feature Preview #5)"

  $cfgPathsFile = Join-Path $scriptDir "fnf-paths.json"
  if ([System.IO.File]::Exists($cfgPathsFile)) {
    try {
      $pcfg = Get-Content -LiteralPath $cfgPathsFile -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($pcfg.v087) { $v087Dir = [string]$pcfg.v087 }
      if ($pcfg.preview5) { $p5Dir = [string]$pcfg.preview5 }
    } catch {}
  }

  if (-not [System.IO.File]::Exists((Join-Path $p5Dir "Funkin.exe"))) {
    $p5Bases = @(
      (Join-Path $downloadsDir "Project Grok Bot"),
      $downloadsDir
    )
    # Preferir la carpeta actual solo si existe; despues buscar en la ubicacion anterior.
    $encontradoP5 = Buscar-Preview5 $p5Bases
    if (-not $encontradoP5) {
      $contenedorProyecto = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $scriptDir))
      if ($contenedorProyecto -and $p5Bases -notcontains $contenedorProyecto) {
        $encontradoP5 = Buscar-Preview5 @($contenedorProyecto)
      }
    }
    if ($encontradoP5) { $p5Dir = $encontradoP5 }
  }

  if (-not [System.IO.File]::Exists((Join-Path $v087Dir "Funkin.exe"))) {
    foreach ($base in @((Join-Path $downloadsDir "Project Grok Bot"), $downloadsDir, (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $scriptDir))))) {
      if (-not $base) { continue }
      $candV087 = [System.IO.Path]::Combine($base, "funkin-windows-64bit")
      if ([System.IO.File]::Exists([System.IO.Path]::Combine($candV087, "Funkin.exe"))) {
        $v087Dir = $candV087
        break
      }
    }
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
  $destinoMod = Join-Path $modsDir $modName
  $directRoot = ""
  if ($esCompleto -and $cfg.modCompleto.rutaLocal) {
    $directRoot = [string]$cfg.modCompleto.rutaLocal
    if ($cfg.modCompleto.raiz) { $directRoot = Ruta-Segura $directRoot ([string]$cfg.modCompleto.raiz) }
    if (-not [System.IO.Directory]::Exists($directRoot)) { throw "No se encontro la carpeta original del mod: $directRoot" }
    $srcCheck = [System.IO.Path]::GetFullPath($directRoot).TrimEnd('\') + '\'
    $dstCheck = [System.IO.Path]::GetFullPath($destinoMod).TrimEnd('\') + '\'
    if ($srcCheck.StartsWith($dstCheck, [System.StringComparison]::OrdinalIgnoreCase) -or
        $dstCheck.StartsWith($srcCheck, [System.StringComparison]::OrdinalIgnoreCase)) {
      throw "La carpeta original del mod coincide con la carpeta temporal de PlayTest."
    }
  }
  if ($SoloPreparar -and [System.IO.Directory]::Exists($destinoMod)) {
    throw "Ya existe un mod temporal; no se reemplaza durante la prueba."
  }
  $modDir = $destinoMod
  if ([System.IO.Directory]::Exists($modDir)) {
    [System.IO.Directory]::Delete($modDir, $true)
  }
  Ensure-Dir $modDir

  $copiadosCompletos = 0
  if ($esCompleto) {
    if ($directRoot) {
      $pendientes = New-Object 'System.Collections.Generic.Stack[string]'
      $pendientes.Push($directRoot)
      while ($pendientes.Count -gt 0) {
        $actual = $pendientes.Pop()
        foreach ($srcFile in [System.IO.Directory]::GetFiles($actual)) {
          $rel = $srcFile.Substring($directRoot.TrimEnd('\').Length).TrimStart('\').Replace('\', '/')
          if ($rel -match '(^|/)__MACOSX/') { continue }
          Copiar-ArchivoMod $srcFile $modDir (Ruta-ModCompleto $rel)
          $copiadosCompletos++
        }
        foreach ($subDir in [System.IO.Directory]::GetDirectories($actual)) {
          if (([System.IO.File]::GetAttributes($subDir) -band [System.IO.FileAttributes]::ReparsePoint) -eq 0) {
            $pendientes.Push($subDir)
          }
        }
      }
      Write-Log "Mod completo copiado desde disco: $directRoot ($copiadosCompletos archivos)"
    } else {
      $archivoZip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
      try {
        foreach ($entry in $archivoZip.Entries) {
          $n = $entry.FullName.Replace('\', '/')
          if (-not $n.StartsWith("mod_completo/") -or $n.EndsWith("/")) { continue }
          Extraer-Entrada $entry $modDir ($n.Substring(13))
          $copiadosCompletos++
        }
      } finally { $archivoZip.Dispose() }
      Write-Log "Mod completo extraido del paquete: $copiadosCompletos archivos"
    }

    $overlay = Join-Path $stageDir "mod_assets"
    if ([System.IO.Directory]::Exists($overlay)) {
      foreach ($f in [System.IO.Directory]::EnumerateFiles($overlay, "*", [System.IO.SearchOption]::AllDirectories)) {
        $rel = $f.Substring($overlay.Length).TrimStart('\').Replace('\', '/')
        if ($rel -ieq "_polymod_meta.json") { continue }
        Copiar-ArchivoMod $f $modDir $rel
      }
    }
  }

  # Copiar assets extra del mod (si vienen en mod_assets/)
  $modAssetsSrc = Join-Path $stageDir "mod_assets"
  if (-not $esCompleto -and [System.IO.Directory]::Exists($modAssetsSrc)) {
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
  $metaPath = Join-Path $modDir "_polymod_meta.json"
  if ($esCompleto -and [System.IO.File]::Exists($metaPath)) {
    try {
      $originalMeta = [System.IO.File]::ReadAllText($metaPath) | ConvertFrom-Json
      if ($originalMeta -is [System.Management.Automation.PSCustomObject]) {
        $originalMeta | Add-Member -NotePropertyName api_version -NotePropertyValue $apiVer -Force
        $metaJson = $originalMeta | ConvertTo-Json -Depth 30
      }
    } catch { Write-Log "Se usa metadata temporal: no se pudo leer la metadata original." }
  }
  Preparar-Destino $metaPath
  [System.IO.File]::WriteAllText($metaPath, $metaJson, (New-Object System.Text.UTF8Encoding($false)))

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
    Preparar-Destino (Join-Path $hxcDir "SliceGCDAutoLaunch.hxc")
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
    Preparar-Destino (Join-Path $hxcDir "SliceGCDAutoLaunch.hxc")
    [System.IO.File]::WriteAllText((Join-Path $hxcDir "SliceGCDAutoLaunch.hxc"), $hxcCode, (New-Object System.Text.UTF8Encoding($false)))
  }

  # Si se lanza en v0.8.7 y el mod temporal trae estructura Preview 5 (gameplay/ o ui/),
  # adaptarlo a la estructura v0.8.7 aunque el paquete se haya armado para Preview 5.
  function Convertir-RutaV087([string]$rel) {
    $poly = ""
    $p = $rel
    if ($p -match '^(_merge|_append|_prepend|_replace)/(.+)$') { $poly = $Matches[1] + "/"; $p = $Matches[2] }
    if ($p -notmatch '^(gameplay|ui)/') { return $rel }
    $audio = $p -match '\.(ogg|mp3|wav|flac)$'
    if ($p -match '^gameplay/(stages|characters|notestyles)/([^/]+)/([^/]+)\.json$') {
      if ($Matches[3] -ieq $Matches[2]) { return $poly + "data/" + $Matches[1].ToLower() + "/" + $Matches[2] + ".json" }
    }
    if ($p -match '^gameplay/(stages|characters|notestyles)/([^/]+)/(.+)\.hxc?$') {
      $tipo = $Matches[1].ToLower(); $id = $Matches[2]; $n = $Matches[3]
      if ($n -ieq $id) { return $poly + "scripts/" + $tipo + "/" + $id + ".hxc" }
      return $poly + "scripts/classes/" + ($n -replace '^.*/', '') + ".hxc"
    }
    if ($p -match '^gameplay/characters/[^/]+/(icon-[^/]+\.png)$') { return $poly + "images/icons/" + $Matches[1] }
    if ($p -match '^gameplay/songs/([^/]+)/(.+)$') {
      $sid = $Matches[1]; $rest = $Matches[2]
      if ($rest -match '^[^/]+\.json$' -and $rest -match '-(chart|metadata)(-[^/]*)?\.json$') { return $poly + "data/songs/" + $sid + "/" + $rest }
      if ($audio -and $rest -notmatch '/') { return $poly + "songs/" + $sid + "/" + $rest }
      if ($esCompleto -and $rest -match '\.hxc?$') {
        $n = ($rest -replace '^.*/', '') -replace '\.hxc?$', ''
        if ($n -ieq $sid -or $n -like ($sid + "-*")) { return $poly + "scripts/songs/" + $n + ".hxc" }
        return $poly + "scripts/classes/" + $n + ".hxc"
      }
    }
    if ($p -match '^gameplay/notekinds/(.+)$') { return $poly + "scripts/notekinds/" + $Matches[1] }
    if ($p -match '^gameplay/dialogue/(boxes|conversations|speakers)/(.+)$') { return $poly + "scripts/dialogue/" + $Matches[1] + "/" + $Matches[2] }
    if ($p -match '^(?:gameplay|ui)/scripts/(.+)$') { return $poly + "scripts/" + $Matches[1] }
    if ($p -match '^(?:gameplay|ui)/shaders/([^/]+\.(?:frag|vert|glsl))$') { return $poly + "shaders/" + $Matches[1] }
    if ($p -match '^ui/shaders/([^/]+\.hxc)$') { return $poly + "scripts/shaders/" + $Matches[1] }
    if ($p -match '^ui/fonts/(.+)$') { return $poly + "fonts/" + $Matches[1] }
    $logico = $p -replace '^gameplay/', ''
    if ($audio) { return $poly + "shared/sounds/" + $logico }
    return $poly + "shared/images/" + $logico
  }

  function Convertir-RefV087([string]$v) {
    if ($v -notmatch '^(gameplay|ui)/') { return $v }
    $ext = ""
    $s = $v
    if ($s -match '^(.+?)(\.(png|xml|txt|ogg|mp3|wav|webp|jpg|jpeg|astc))$') { $s = $Matches[1]; $ext = $Matches[2] }
    $logico = $s -replace '^gameplay/', ''
    return "shared:" + $logico + $ext
  }

  if (-not $useP5) {
    $dirsTop = @(Get-ChildItem -LiteralPath $modDir -Directory -Force)
    $hayP5 = @($dirsTop | Where-Object { $_.Name -match '^(gameplay|ui)$' }).Count -gt 0
    if (-not $hayP5) {
      $hayP5 = @($dirsTop | Where-Object { $_.Name -match '^_(merge|append|prepend|replace)$' } | ForEach-Object {
        Get-ChildItem -LiteralPath $_.FullName -Directory -Force | Where-Object { $_.Name -match '^(gameplay|ui)$' }
      }).Count -gt 0
    }
    if ($hayP5) {
      Write-Log "Adaptando estructura Preview 5 del mod temporal a v0.8.7..."
      $archivos = @(Get-ChildItem -LiteralPath $modDir -Recurse -File -Force)
      $rels = @{}
      foreach ($f in $archivos) { $rels[$f.FullName] = $f.FullName.Substring($modDir.Length).TrimStart('\', '/').Replace('\', '/') }
      $atlasMap = @{}
      foreach ($r in $rels.Values) {
        if ($r -match '(^|/)animation\.json$') {
          $a = $r -replace '/[^/]+$', ''
          $atlasMap[$a] = $a
        }
      }
      $movidos = 0
      foreach ($f in $archivos) {
        $rel = $rels[$f.FullName]
        if ($rel -ieq "_polymod_meta.json" -or $rel -ieq "scripts/modules/SliceGCDAutoLaunch.hxc") { continue }
        $core = $rel -replace '^(_merge|_append|_prepend|_replace)/', ''
        if ($core -notmatch '^(gameplay|ui)/') { continue }
        $atlasBase = $null
        $idx = $rel.LastIndexOf('/')
        while ($idx -gt 0) {
          $parent = $rel.Substring(0, $idx)
          if ($atlasMap.ContainsKey($parent)) { $atlasBase = $atlasMap[$parent]; break }
          $idx = $parent.LastIndexOf('/')
        }
        if ($atlasBase -and $rel -notmatch '\.hxc?$') {
          $dest = (Convertir-RutaV087 $atlasBase) + $rel.Substring($atlasBase.Length)
        } else {
          $dest = Convertir-RutaV087 $rel
        }
        if ($dest -eq $rel) { continue }
        $destFull = Join-Path $modDir ($dest.Replace('/', '\'))
        if ([System.IO.File]::Exists($destFull)) {
          # Ya existe el equivalente (p. ej. icono repetido): quitar el original Preview 5
          try { [System.IO.File]::Delete($f.FullName) } catch {}
          continue
        }
        Ensure-Dir (Split-Path -Parent $destFull)
        if ($rel -match '\.(json|hxc|hx)$') {
          $txt = [System.IO.File]::ReadAllText($f.FullName)
          if ($rel -match '\.json$') {
            $txt = [regex]::Replace($txt, '("(?:assetPath|audioPath|imagePath|soundPath|musicPath)"\s*:\s*")([^"]+)(")', {
              param($mm) $mm.Groups[1].Value + (Convertir-RefV087 $mm.Groups[2].Value) + $mm.Groups[3].Value
            })
            if ($dest -match '^(_merge/|_append/|_prepend/|_replace/)?data/(stages|characters|notestyles)/[^/]+\.json$' -and $txt -notmatch '"version"\s*:\s*"1\.0\.\d+"') {
              if ($txt -match '"version"\s*:') { $txt = [regex]::Replace($txt, '"version"\s*:\s*"[^"]*"', '"version": "1.0.2"') }
              else { $txt = [regex]::Replace($txt, '^\s*\{', "{`n  `"version`": `"1.0.2`",", 1) }
            }
          } else {
            $txt = [regex]::Replace($txt, '(["''])((?:gameplay|ui)/[^"''\r\n]+)\1', {
              param($mm) $mm.Groups[1].Value + (Convertir-RefV087 $mm.Groups[2].Value) + $mm.Groups[1].Value
            })
          }
          [System.IO.File]::WriteAllText($destFull, $txt, (New-Object System.Text.UTF8Encoding($false)))
          [System.IO.File]::Delete($f.FullName)
        } else {
          [System.IO.File]::Move($f.FullName, $destFull)
        }
        $movidos++
      }
      foreach ($d in @("gameplay", "ui", "_merge\gameplay", "_merge\ui", "_append\gameplay", "_append\ui", "_prepend\gameplay", "_prepend\ui", "_replace\gameplay", "_replace\ui")) {
        $dd = Join-Path $modDir $d
        if ([System.IO.Directory]::Exists($dd) -and @(Get-ChildItem -LiteralPath $dd -Recurse -File -Force).Count -eq 0) {
          [System.IO.Directory]::Delete($dd, $true)
        }
      }
      Write-Log "Archivos adaptados a v0.8.7: $movidos"
    }
  }

  # La song actual siempre tiene prioridad, incluso despues de adaptar la estructura.
  if ($esCompleto -and [System.IO.Directory]::Exists($songSrc)) {
    foreach ($f in [System.IO.Directory]::GetFiles($songSrc)) {
      $n = [System.IO.Path]::GetFileName($f)
      if ($n -ieq "manifest.json") { continue }
      if ($useP5) { $rel = "gameplay/songs/" + $songId + "/" + $n }
      elseif ([System.IO.Path]::GetExtension($n) -ieq ".json") { $rel = "data/songs/" + $songId + "/" + $n }
      else { $rel = "songs/" + $songId + "/" + $n }
      Copiar-ArchivoMod $f $modDir $rel
    }
  }

  # En Preview 5, asegurar que slicegcd-test este habilitado en mods/enabled.txt
  $enabledPath = Join-Path $modsDir "enabled.txt"
  if ($useP5 -and -not $SoloPreparar) {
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
  if ($SoloPreparar) {
    Write-Log "Prueba de armado completada sin abrir FNF: $modDir"
    Write-Output "MOD_PREPARADO=$modDir"
    $conservarPrueba = $true
  } else {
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
  }
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
  exit 1
} finally {
  if ($stageDir -and [System.IO.Directory]::Exists($stageDir)) {
    try { [System.IO.Directory]::Delete($stageDir, $true) } catch {}
  }
  if (-not $conservarPrueba -and $modDir -and [System.IO.Directory]::Exists($modDir)) {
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
