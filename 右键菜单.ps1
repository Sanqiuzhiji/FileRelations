param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $PSScriptRoot 'node_modules\electron\dist\electron.exe'
$entry = Join-Path $PSScriptRoot 'main.cjs'
$store = Join-Path $PSScriptRoot 'data'
if (!(Test-Path -LiteralPath $exe) -or !(Test-Path -LiteralPath $entry)) { throw '找不到枝联主程序' }
$verbs = @{
  'Directory\shell\FileRelations' = '%1'
  'Directory\Background\shell\FileRelations' = '%V'
}
$classes = [Microsoft.Win32.Registry]::CurrentUser
foreach ($verb in $verbs.Keys) {
  $key = 'Software\Classes\' + $verb
  $existing = $classes.OpenSubKey($key)
  if ($existing) {
    try {
      if ($existing.GetValue('FileRelationsProject') -ne $PSScriptRoot) { throw "菜单入口已有其他程序使用：$key" }
    } finally { $existing.Dispose() }
  }
}
foreach ($verb in $verbs.Keys) {
  $key = 'Software\Classes\' + $verb
  if ($Remove) {
    $classes.DeleteSubKeyTree($key,$false)
    continue
  }
  $menu = $classes.CreateSubKey($key)
  try {
    $menu.SetValue('FileRelationsProject',$PSScriptRoot)
    $menu.SetValue('','用枝联打开')
    $menu.SetValue('Icon','"' + $exe + '",0')
    $menu.SetValue('MultiSelectModel','Single')
    $cmd = $menu.CreateSubKey('command')
    try {
      $line = '"{0}" "{1}" "--user-data-dir={2}" "--open-folder={3}\."' -f $exe,$entry,$store,$verbs[$verb]
      $cmd.SetValue('',$line)
      $cmd.GetValue('')
    } finally { $cmd.Dispose() }
  } finally { $menu.Dispose() }
}
