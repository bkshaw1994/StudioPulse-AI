@REM Licensed to the Apache Software Foundation (ASF) under one
@REM or more contributor license agreements.
@echo off
setlocal enabledelayedexpansion

set "SCRIPT_DIR=%~dp0"
set "WRAPPER_PROPS=%SCRIPT_DIR%.mvn\wrapper\maven-wrapper.properties"

for /f "usebackq tokens=1,* delims==" %%A in ("%WRAPPER_PROPS%") do (
    if "%%A"=="distributionUrl" set "DIST_URL=%%B"
)

for %%F in ("%DIST_URL%") do set "DIST_ZIP=%%~nxF"
set "DIST_NAME=%DIST_ZIP:.zip=%"
if "%MAVEN_USER_HOME%"=="" set "MAVEN_USER_HOME=%USERPROFILE%\.m2"
set "MAVEN_HOME=%MAVEN_USER_HOME%\wrapper\dists\%DIST_NAME%"

if not exist "%MAVEN_HOME%\bin\mvn.cmd" (
    mkdir "%MAVEN_HOME%" 2>nul
    set "TMP_ZIP=%MAVEN_HOME%\%DIST_ZIP%"
    powershell -NoProfile -Command "Invoke-WebRequest -Uri '%DIST_URL%' -OutFile '!TMP_ZIP!'; Expand-Archive -Path '!TMP_ZIP!' -DestinationPath '%MAVEN_HOME%\.extract' -Force"
    for /d %%D in ("%MAVEN_HOME%\.extract\*") do xcopy "%%D\*" "%MAVEN_HOME%\" /E /I /Q /Y >nul
    rmdir /s /q "%MAVEN_HOME%\.extract"
    del /f /q "%TMP_ZIP%"
)

call "%MAVEN_HOME%\bin\mvn.cmd" %*
