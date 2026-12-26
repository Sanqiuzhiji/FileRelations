$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$staging=Join-Path $PSScriptRoot ('work\notebook-'+[guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path $staging
foreach($file in @('main.cjs','worker.cjs','storage.cjs','library.cjs','indexer.cjs','preload.cjs','index.html','app.css','app.js','使用说明.md','便携资料库说明.txt','启动枝联.cmd','右键菜单.ps1')){
  Copy-Item -LiteralPath $file -Destination $staging
}
$dist=New-Item -ItemType Directory -Path (Join-Path $staging 'node_modules\electron')
Copy-Item -LiteralPath 'node_modules\electron\dist' -Destination $dist.FullName -Recurse
foreach($pkg in @('react','react-dom','scheduler','cytoscape','lucide-react')){
  Copy-Item -LiteralPath "node_modules\$pkg\LICENSE" -Destination (Join-Path $staging "LICENSE-$pkg.txt")
}
if(Test-Path (Join-Path $staging 'data')){throw '本机数据不得打包'}
$outFile=Join-Path $PSScriptRoot '枝联-笔记本版.zip'
if(Test-Path -LiteralPath $outFile){throw '压缩包已存在'}
[IO.Compression.ZipFile]::CreateFromDirectory($staging,$outFile,[IO.Compression.CompressionLevel]::Fastest,$false,[Text.Encoding]::UTF8)
$archive=[IO.Compression.ZipFile]::OpenRead($outFile)
try{
  $contents=$archive.Entries.FullName
  foreach($name in @('node_modules/electron/dist/electron.exe','app.js','main.cjs','启动枝联.cmd','library.cjs')){
    if($name -notin $contents){throw "缺少 $name"}
  }
  if($contents -match '(^data/|^work/|\.sqlite|^\.cache)'){throw '包含额外数据'}
  Get-Item -LiteralPath $outFile | Select-Object Name,Length
}finally{$archive.Dispose()}
