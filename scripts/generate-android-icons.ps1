Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$res = Join-Path $root "android\app\src\main\res"
$icon = Join-Path $root "public\icons\icon-512.png"
$maskable = Join-Path $root "public\icons\icon-maskable-512.png"

if (-not (Test-Path $res)) { throw "Android project not found at $res (run 'npx cap add android' first)" }

$sizes = @(
  @{ dir = "mipmap-mdpi"; legacy = 48; fg = 108 },
  @{ dir = "mipmap-hdpi"; legacy = 72; fg = 162 },
  @{ dir = "mipmap-xhdpi"; legacy = 96; fg = 216 },
  @{ dir = "mipmap-xxhdpi"; legacy = 144; fg = 324 },
  @{ dir = "mipmap-xxxhdpi"; legacy = 192; fg = 432 }
)

function Save-Resized {
  param([string]$Source, [string]$Target, [int]$Size)
  $img = [System.Drawing.Bitmap]::FromFile($Source)
  $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.DrawImage($img, 0, 0, $Size, $Size)
  $g.Dispose(); $img.Dispose()
  $bmp.Save($Target, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

foreach ($s in $sizes) {
  $dir = Join-Path $res $s.dir
  New-Item -ItemType Directory -Force -Path $dir | Out-Null

  $legacyPath = Join-Path $dir "ic_launcher.png"
  Save-Resized -Source $icon -Target $legacyPath -Size $s.legacy
  Copy-Item $legacyPath (Join-Path $dir "ic_launcher_round.png") -Force

  $fgPath = Join-Path $dir "ic_launcher_foreground.png"
  Save-Resized -Source $maskable -Target $fgPath -Size $s.fg

  Write-Host ("{0,-18} launcher {1}px, foreground {2}px" -f $s.dir, $s.legacy, $s.fg)
}

# Adaptive icon background colour = app brand green
$valuesDir = Join-Path $res "values"
New-Item -ItemType Directory -Force -Path $valuesDir | Out-Null
@'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#064E3B</color>
</resources>
'@ | Set-Content (Join-Path $valuesDir "ic_launcher_background.xml") -Encoding utf8

Write-Host "`nAndroid launcher icons written."
