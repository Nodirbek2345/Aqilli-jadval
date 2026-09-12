Add-Type -AssemblyName System.Drawing

$width = 512
$height = 512
$bmp = New-Object System.Drawing.Bitmap $width, $height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias

$rect = New-Object System.Drawing.Rectangle 0, 0, $width, $height
$color1 = [System.Drawing.Color]::FromArgb(37, 99, 235)
$color2 = [System.Drawing.Color]::FromArgb(30, 58, 138)
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, $color1, $color2, 45.0
$g.FillRectangle($brush, $rect)

$font = [System.Drawing.Font]::new("Arial", [float]220, [System.Drawing.FontStyle]::Bold)
$textBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
$sf = New-Object System.Drawing.StringFormat
$sf.Alignment = [System.Drawing.StringAlignment]::Center
$sf.LineAlignment = [System.Drawing.StringAlignment]::Center

$rectF = New-Object System.Drawing.RectangleF 0, 0, $width, $height
$g.DrawString("E", $font, $textBrush, $rectF, $sf)

$targetPath = "d:\Loyihalar\Jadval\apps\desktop\app-icon.png"
$bmp.Save($targetPath, [System.Drawing.Imaging.ImageFormat]::Png)

$g.Dispose()
$bmp.Dispose()
Write-Host "Created $targetPath"
