Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$srcPath = Join-Path $root "src\assets\images\mza-logo.png"
$outDir = Join-Path $root "public\icons"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$src = [System.Drawing.Bitmap]::FromFile($srcPath)

# ---- 1. Find the alpha bounding box of the upper part (arch + crescent + Kaaba) ----
$maxY = [int]($src.Height * 0.53)   # stop above the big "MZA" lettering
$minX = $src.Width; $maxX = 0; $minYO = $src.Height; $maxYO = 0
for ($y = 0; $y -lt $maxY; $y += 2) {
  for ($x = 0; $x -lt $src.Width; $x += 2) {
    if ($src.GetPixel($x, $y).A -gt 24) {
      if ($x -lt $minX) { $minX = $x }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minYO) { $minYO = $y }
      if ($y -gt $maxYO) { $maxYO = $y }
    }
  }
}
$cropX = [Math]::Max(0, $minX - 6)
$cropY = [Math]::Max(0, $minYO - 6)
$cropW = [Math]::Min($src.Width - $cropX, ($maxX - $minX) + 12)
$cropH = [Math]::Min($maxY - $cropY, ($maxYO - $minYO) + 12)
Write-Host "crop: $cropX,$cropY ${cropW}x${cropH}"

$logo = $src.Clone([System.Drawing.Rectangle]::new($cropX, $cropY, $cropW, $cropH), $src.PixelFormat)

$brand = [System.Drawing.Color]::FromArgb(255, 6, 78, 59)   # #064E3B

function New-Icon {
  param([int]$Size, [double]$Fill, [string]$FileName, [bool]$Opaque = $true)
  $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

  # brand background (full bleed, OS applies its own rounded mask)
  $g.Clear($brand)

  # subtle inner ring for depth
  $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(45, 255, 255, 255), [Math]::Max(1, $Size * 0.012))
  $inset = $Size * 0.055
  $g.DrawEllipse($ringPen, $inset, $inset, $Size - 2 * $inset, $Size - 2 * $inset)

  # fit logo inside the fill fraction, preserving aspect ratio
  $box = $Size * $Fill
  $scale = [Math]::Min($box / $logo.Width, $box / $logo.Height)
  $w = [int][Math]::Round($logo.Width * $scale)
  $h = [int][Math]::Round($logo.Height * $scale)
  $dx = [int](($Size - $w) / 2)
  $dy = [int](($Size - $h) / 2)

  $attr = New-Object System.Drawing.Imaging.ImageAttributes
  $attr.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
  $rect = New-Object System.Drawing.Rectangle($dx, $dy, $w, $h)
  $g.DrawImage($logo, $rect, 0, 0, $logo.Width, $logo.Height, [System.Drawing.GraphicsUnit]::Pixel, $attr)
  $attr.Dispose()

  $path = Join-Path $outDir $FileName
  if ($Opaque) {
    $flatBmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $fg = [System.Drawing.Graphics]::FromImage($flatBmp)
    $fg.Clear($brand)
    $fg.DrawImage($bmp, 0, 0)
    $fg.Dispose()
    $flatBmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $flatBmp.Dispose()
  } else {
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  }

  $ringPen.Dispose(); $g.Dispose(); $bmp.Dispose()
  Write-Host ("{0,-28} {1}px  ({2} KB)" -f $FileName, $Size, [math]::Round((Get-Item $path).Length / 1KB))
}

# "any" icons: art fills 66% of the square
New-Icon -Size 192  -Fill 0.66 -FileName "icon-192.png"        -Flat $false
New-Icon -Size 512  -Fill 0.66 -FileName "icon-512.png"        -Flat $false
New-Icon -Size 1024 -Fill 0.66 -FileName "icon-1024.png"       -Flat $false
# maskable: art must stay inside the 80% safe zone -> 50% fill
New-Icon -Size 192  -Fill 0.50 -FileName "icon-maskable-192.png" -Flat $true
New-Icon -Size 512  -Fill 0.50 -FileName "icon-maskable-512.png" -Flat $true
# iOS home screen (opaque, no alpha)
New-Icon -Size 180  -Fill 0.62 -FileName "apple-touch-icon.png" -Flat $true
# browser tab
New-Icon -Size 32   -Fill 0.74 -FileName "favicon-32.png"       -Flat $true
New-Icon -Size 16   -Fill 0.80 -FileName "favicon-16.png"       -Flat $true

# favicon.ico wrapping the 32px png is handled by index.html referencing png directly
$logo.Dispose(); $src.Dispose()
Write-Host "`nIcons written to: $outDir"
