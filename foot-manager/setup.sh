#!/bin/bash

# Football Manager Game Setup Script
# This script installs dependencies and starts the development server

echo "🏆 Football Manager - Setup Script"
echo "================================="

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js first."
    exit 1
fi

echo "✅ Node.js is installed"

# Check if npm is installed
if ! command -v npm &> /dev/null; then
    echo "❌ npm is not installed. Please install npm first."
    exit 1
fi

echo "✅ npm is installed"

# Install dependencies
echo "📦 Installing dependencies..."
npm install

if [ $? -eq 0 ]; then
    echo "✅ Dependencies installed successfully"
else
    echo "❌ Failed to install dependencies"
    exit 1
fi

# Check if Expo CLI is installed globally
if ! command -v expo &> /dev/null; then
    echo "📱 Installing Expo CLI globally..."
    npm install -g expo-cli
    
    if [ $? -eq 0 ]; then
        echo "✅ Expo CLI installed successfully"
    else
        echo "❌ Failed to install Expo CLI"
        exit 1
    fi
else
    echo "✅ Expo CLI is already installed"
fi

echo ""
echo "🚀 Setup complete! You can now run the game with:"
echo "   expo start"
echo ""
echo "📱 Then:"
echo "   - Press 'i' for iOS simulator"
echo "   - Press 'a' for Android emulator"
echo "   - Press 'w' for web browser"
echo "   - Scan QR code with Expo Go app on your phone"
echo ""
echo "⚽ Enjoy your Football Manager game!"