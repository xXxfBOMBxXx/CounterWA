@echo off
title STRIKE OPS - Web FPS Server
set PYTHON_EXE=C:\Users\Mahan\AppData\Local\Programs\Python\Python312\python.exe
if exist "%PYTHON_EXE%" (
  "%PYTHON_EXE%" "%~dp0serve.py"
) else (
  python "%~dp0serve.py"
)
pause
