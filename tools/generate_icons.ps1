<#
マスター画像から Android・iPhone・Web・ストア掲載用の全アイコンPNGとフィーチャーグラフィックを自動生成するスクリプト。
使い方:
  powershell -ExecutionPolicy Bypass -File tools\generate_icons.ps1 -Source <正方形画像> [-ForegroundSource <Android前景透過画像>] [-FeatureSource <1024x500バナー画像>]
#>
param(
  [string]$Source = "assets\icon-master-1024.png",
  [string]$ForegroundSource = "",
  [string]$FeatureSource = ""
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
function Resolve-InputPath([string]$p) {
  if ([string]::IsNullOrWhiteSpace($p)) { return "" }
  if ([System.IO.Path]::IsPathRooted($p)) { return $p }
  return (Join-Path $root $p)
}

$srcPath = Resolve-InputPath $Source
$fgPath = Resolve-InputPath $ForegroundSource
$featPath = Resolve-InputPath $FeatureSource

if (-not (Test-Path $srcPath)) {
  throw "元画像が見つかりません: $srcPath"
}

function Load-ImageCopy([string]$path) {
  $bytes = [System.IO.File]::ReadAllBytes($path)
  $ms = New-Object System.IO.MemoryStream(, $bytes)
  $img = [System.Drawing.Image]::FromStream($ms)
  return @{ img = $img; ms = $ms }
}

function Save-ResizedPng {
  param(
    [System.Drawing.Image]$Img,
    [string]$OutPath,
    [int]$Width,
    [int]$Height,
    [switch]$OpaqueRgb,
    [switch]$CircleMask,
    [switch]$KeepAlpha
  )
  $dir = Split-Path -Parent $OutPath
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }

  $fmt = if ($OpaqueRgb) { [System.Drawing.Imaging.PixelFormat]::Format24bppRgb } else { [System.Drawing.Imaging.PixelFormat]::Format32bppArgb }
  $bmp = New-Object System.Drawing.Bitmap($Width, $Height, $fmt)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try {
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

    if ($CircleMask) {
      $g.Clear([System.Drawing.Color]::Transparent)
      $path = New-Object System.Drawing.Drawing2D.GraphicsPath
      $path.AddEllipse(0, 0, $Width, $Height)
      $g.SetClip($path)
      $g.DrawImage($Img, 0, 0, $Width, $Height)
      $path.Dispose()
    } elseif ($KeepAlpha) {
      $g.Clear([System.Drawing.Color]::Transparent)
      $g.DrawImage($Img, 0, 0, $Width, $Height)
    } else {
      $g.Clear([System.Drawing.Color]::FromArgb(255, 246, 236)) # #FFF6EC
      $g.DrawImage($Img, 0, 0, $Width, $Height)
    }

    $bmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $g.Dispose()
    $bmp.Dispose()
  }
}

$loadedSrc = Load-ImageCopy $srcPath
$loadedFg = if ($fgPath -and (Test-Path $fgPath)) { Load-ImageCopy $fgPath } else { $null }
$loadedFeat = if ($featPath -and (Test-Path $featPath)) { Load-ImageCopy $featPath } else { $null }

try {
  $img = $loadedSrc.img
  $fgImg = if ($loadedFg) { $loadedFg.img } else { $img }

  # 1. マスター & ストア提出用
  Save-ResizedPng -Img $img -OutPath (Join-Path $root "assets\icon-master-1024.png") -Width 1024 -Height 1024 -OpaqueRgb
  Save-ResizedPng -Img $img -OutPath (Join-Path $root "assets\icon-playstore-512.png") -Width 512 -Height 512 -OpaqueRgb
  if ($loadedFeat) {
    Save-ResizedPng -Img $loadedFeat.img -OutPath (Join-Path $root "assets\feature-graphic-1024x500.png") -Width 1024 -Height 500 -OpaqueRgb
  }

  # 2. iOS AppIcon (App Store 必須: 1024x1024 透過なしRGB PNG)
  Save-ResizedPng -Img $img -OutPath (Join-Path $root "ios\App\App\Assets.xcassets\AppIcon.appiconset\AppIcon-512@2x.png") -Width 1024 -Height 1024 -OpaqueRgb

  # 3. Android 各解像度 (mipmap-mdpi 〜 xxxhdpi)
  $androidSizes = @(
    @{ dir = "mipmap-mdpi";    icon = 48;  fg = 108 },
    @{ dir = "mipmap-hdpi";    icon = 72;  fg = 162 },
    @{ dir = "mipmap-xhdpi";   icon = 96;  fg = 216 },
    @{ dir = "mipmap-xxhdpi";  icon = 144; fg = 324 },
    @{ dir = "mipmap-xxxhdpi"; icon = 192; fg = 432 }
  )
  foreach ($s in $androidSizes) {
    $base = Join-Path $root ("android\app\src\main\res\" + $s.dir)
    Save-ResizedPng -Img $img -OutPath (Join-Path $base "ic_launcher.png") -Width $s.icon -Height $s.icon -OpaqueRgb
    Save-ResizedPng -Img $img -OutPath (Join-Path $base "ic_launcher_round.png") -Width $s.icon -Height $s.icon -CircleMask
    if ($loadedFg) {
      Save-ResizedPng -Img $fgImg -OutPath (Join-Path $base "ic_launcher_foreground.png") -Width $s.fg -Height $s.fg -KeepAlpha
    } else {
      Save-ResizedPng -Img $fgImg -OutPath (Join-Path $base "ic_launcher_foreground.png") -Width $s.fg -Height $s.fg -OpaqueRgb
    }
  }

  # 4. Web版アイコン
  Save-ResizedPng -Img $img -OutPath (Join-Path $root "www\icons\favicon-32.png") -Width 32 -Height 32 -OpaqueRgb
  Save-ResizedPng -Img $img -OutPath (Join-Path $root "www\icons\apple-touch-icon.png") -Width 180 -Height 180 -OpaqueRgb
  Save-ResizedPng -Img $img -OutPath (Join-Path $root "www\icons\icon-192.png") -Width 192 -Height 192 -OpaqueRgb
  Save-ResizedPng -Img $img -OutPath (Join-Path $root "www\icons\icon-512.png") -Width 512 -Height 512 -OpaqueRgb

  Write-Output "OK: 全アイコンPNG(22件)およびフィーチャーグラフィックを生成しました"
} finally {
  $loadedSrc.img.Dispose(); $loadedSrc.ms.Dispose()
  if ($loadedFg) { $loadedFg.img.Dispose(); $loadedFg.ms.Dispose() }
  if ($loadedFeat) { $loadedFeat.img.Dispose(); $loadedFeat.ms.Dispose() }
}
