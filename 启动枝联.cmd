@echo off
cd /d "%~dp0"
set "TMP=%CD%\.cache"
set "TEMP=%TMP%"
set "ELECTRON_RUN_AS_NODE="
set "NODE_OPTIONS="
if exist "build.cjs" (
  if not exist "node_modules\esbuild\" (
    echo Run npm ci in the project directory first.
    pause
    exit /b 1
  )
  node build.cjs || (pause & exit /b 1)
  if not exist "node_modules\electron\dist\electron.exe" node -e "require('electron')" || (pause & exit /b 1)
)
start "" "%CD%\node_modules\electron\dist\electron.exe" "%CD%\main.cjs" "--user-data-dir=%CD%\data"
