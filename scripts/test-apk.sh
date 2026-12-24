#!/usr/bin/env bash
# Builds the test APK. Needs: Node (.nvmrc), JDK 21 and the Android SDK (ANDROID_HOME).
# Arguments go to Gradle.
set -euo pipefail
cd "$(dirname "$0")/../web"

npm ci
npm run build:android
cd android
./gradlew assembleDebug --console=plain "$@"
echo "$PWD/app/build/outputs/apk/debug/app-debug.apk"
