@echo off
cd /d "%~dp0"
if not exist venv\Scripts\python.exe (
  python -m venv venv
  venv\Scripts\python -m pip install -r requirements.txt
)
start "" http://localhost:8200
venv\Scripts\python run.py
pause
