@echo off
REM Football Manager Game Setup Script for Windows
REM This script installs dependencies and starts the development server

echo.
echo 🏆 Football Manager - Setup Script
echo =================================
echo.

REM Check if Node.js is installed
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ Node.js is not installed. Please install Node.js first.
    pause
    exit /b 1
)

echo ✅ Node.js is installed

REM Check if npm is installed
npm --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ npm is not installed. Please install npm first.
    pause
    exit /b 1
)

echo ✅ npm is installed

REM Install dependencies
echo 📦 Installing dependencies...
npm install

if %errorlevel% neq 0 (
    echo ❌ Failed to install dependencies
    pause
    exit /b 1
)

echo ✅ Dependencies installed successfully

REM Check if Expo CLI is installed globally
expo --version >nul 2>&1
if %errorlevel% neq 0 (
    echo 📱 Installing Expo CLI globally...
    npm install -g expo-cli
    
    if %errorlevel% neq 0 (
        echo ❌ Failed to install Expo CLI
        pause
        exit /b 1
    )
    
    echo ✅ Expo CLI installed successfully
) else (
    echo ✅ Expo CLI is already installed
)

echo.
echo 🚀 Setup complete! You can now run the game with:
echo    expo start
echo.
echo 📱 Then:
echo    - Press 'i' for iOS simulator
echo    - Press 'a' for Android emulator  
echo    - Press 'w' for web browser
echo    - Scan QR code with Expo Go app on your phone
echo.
echo ⚽ Enjoy your Football Manager game!
echo.
pause