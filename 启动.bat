@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title 班级小管家启动器
cd /d "%~dp0"

rem 优先使用 py 启动器；它比 Microsoft Store 的 python 别名更可靠
py -3 -c "import http.server" >nul 2>nul
if not errorlevel 1 (
  set "PY=py -3"
) else (
  python -c "import http.server" >nul 2>nul
  if not errorlevel 1 (
    set "PY=python"
  ) else (
    python3 -c "import http.server" >nul 2>nul
    if not errorlevel 1 set "PY=python3"
  )
)

if not defined PY goto NO_PY

rem 从 8765 开始找一个空闲端口，避免旧服务占用导致打不开
set "PORT="
for %%P in (8765 8766 8767 8768 8769 8770) do (
  if not defined PORT (
    netstat -ano | findstr /C:":%%P " | findstr /C:"LISTENING" >nul 2>nul || set "PORT=%%P"
  )
)
if not defined PORT set "PORT=8765"

echo 正在启动本地服务：http://127.0.0.1:!PORT!/
echo 请保持弹出的“班级小管家本地服务”窗口开启；关闭该窗口即停止服务。
rem 使用 serve.py（禁用缓存），确保每次打开都加载最新代码，而非浏览器旧缓存
if exist "%~dp0serve.py" (
  start "" /min cmd /k !PY! "%~dp0serve.py" !PORT!
) else (
  start "" /min cmd /k !PY! -m http.server !PORT! --bind 127.0.0.1
)

rem 等服务器真正监听后再打开浏览器，最多等待约 12 秒
set /a TRY=0
:WAIT_SERVER
netstat -ano | findstr /C:":!PORT! " | findstr /C:"LISTENING" >nul 2>nul
if not errorlevel 1 goto SERVER_READY
set /a TRY+=1
if !TRY! GEQ 12 goto SERVER_TIMEOUT
ping -n 2 127.0.0.1 >nul 2>nul
goto WAIT_SERVER

:SERVER_READY
echo 本地服务已就绪，正在打开浏览器……
start "" "http://127.0.0.1:!PORT!/"
goto LAUNCH_DONE

:SERVER_TIMEOUT
echo 警告：本地服务似乎尚未就绪，仍将尝试打开浏览器。
start "" "http://127.0.0.1:!PORT!/"

:LAUNCH_DONE
ping -n 3 127.0.0.1 >nul 2>nul
endlocal
exit /b 0

:NO_PY
echo 未检测到可用的 Python 3，尝试直接用浏览器打开 index.html。
echo 若登录或本地存储异常，请安装 Python 3 后重试，或用任意静态服务器托管本目录。
start "" "%~dp0index.html"
ping -n 4 127.0.0.1 >nul 2>nul
endlocal
exit /b 0
