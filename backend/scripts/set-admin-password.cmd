@echo off
REM Runs the PowerShell wrapper without depending on PowerShell's script
REM execution policy or the npm.cmd/npm.ps1 shim.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0set-admin-password.ps1" %*
