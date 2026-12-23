@echo off
powershell -NoProfile -Command "Set-Content -LiteralPath '%~dp0control.json' -Value '{\"volume\":0.55,\"action\":\"stop\"}' -Encoding UTF8"
echo Study DJ stopped.
