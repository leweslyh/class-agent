@echo off
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
  echo 正在启动本地服务器：http://127.0.0.1:8765/
  echo 请保持弹出的“班级小管家本地服务”窗口开启；关闭该窗口即停止服务。
  start "班级小管家本地服务" cmd /k python -m http.server 8765 --bind 127.0.0.1
  timeout /t 1 /nobreak >nul
  start "" "http://127.0.0.1:8765/"
) else (
  echo 未检测到 Python，直接用浏览器打开 index.html。
  echo 若浏览器限制本地文件存储，请改用任意静态服务器打开本目录。
  start "" "%~dp0index.html"
)
timeout /t 2 /nobreak >nul
