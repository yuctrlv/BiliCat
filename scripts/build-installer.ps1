$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot
$exe = Join-Path $root 'BiliCat安装器.exe'
$ico = Join-Path $PSScriptRoot ("installer\" + [guid]::NewGuid() + ".ico")
$oldTemp = $env:TEMP
$oldTmp = $env:TMP
$bitmap = [Drawing.Bitmap]::new(64,64)
$canvas = [Drawing.Graphics]::FromImage($bitmap)
$canvas.SmoothingMode = 'AntiAlias'
$pink = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(247,87,144))
$stream = [IO.MemoryStream]::new()
try {
    $canvas.FillPolygon($pink,[Drawing.Point[]]@('6,5','24,16','40,16','58,5','58,37','6,37'))
    $canvas.FillEllipse($pink,6,16,52,44)
    foreach ($x in 19,39) { $canvas.FillEllipse([Drawing.Brushes]::White,$x,30,6,10) }
    $pen = [Drawing.Pen]::new([Drawing.Color]::White,3)
    foreach ($x in 24,32) { $canvas.DrawArc($pen,$x,40,8,8,0,180) }
    $pen.Dispose()
    $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
    $writer = [IO.BinaryWriter]::new([IO.File]::Create($ico))
    try {
        $writer.Write([byte[]](0,0,1,0,1,0,64,64,0,0,1,0,32,0))
        $writer.Write([int]$stream.Length)
        $writer.Write([int]22)
        $writer.Write($stream.ToArray())
    } finally { $writer.Dispose() }
    $env:TEMP = $env:TMP = Split-Path $ico
    & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /optimize+ "/win32icon:$ico" "/out:$exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll "$PSScriptRoot\installer\BiliCatInstaller.cs"
    if ($LASTEXITCODE -or (Get-Item $exe).Length -ge 100000) { throw '安装器构建失败或超过体积限制' }
    Get-Item $exe | Select-Object FullName, Length
} finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
    $canvas.Dispose()
    $bitmap.Dispose()
    $stream.Dispose()
    $pink.Dispose()
    if (Test-Path $ico) { Remove-Item -LiteralPath $ico }
}

