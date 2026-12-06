# Android build — مصباح الهداية reader

The Android app is a single Kotlin `WebView` shell around the bundled web
reader. The book text, the nine MP3 recordings and the Arabic fonts ship
inside the APK; nothing is downloaded at runtime.

Reading aloud for chapters without a recording uses the device's own Arabic
speech engine through a small JS bridge:

| JS side (`src/offline/tts.ts`) | Kotlin side (`MainActivity.kt`) |
| --- | --- |
| `AndroidTts.isAvailable()` | Arabic `TextToSpeech` engine ready |
| `AndroidTts.speak(text, index)` | `TextToSpeech.speak(...)` |
| `AndroidTts.stop()` | `TextToSpeech.stop()` |
| `AndroidTts.setRate(rate)` | `TextToSpeech.setSpeechRate(...)` |
| `window.__misbahTtsEvent('done' \| 'error' \| 'ready', index, message)` | `UtteranceProgressListener` |

## Build

Requirements: JDK 17+, Android SDK (`platforms;android-34`,
`build-tools;34.0.0`) and Gradle 8.7 (or the wrapper).

```bash
./android/build-web.sh                       # web bundle -> app assets
cd android
ANDROID_HOME=$HOME/android-sdk ./gradlew assembleRelease
```

Signed output: `android/app/build/outputs/apk/release/app-release.apk`.
Without `android/keystore.properties` the release build is unsigned; run
`assembleDebug` for an installable debug-signed APK instead.

Signing key (generate once, keep it out of git):

```bash
keytool -genkeypair -v -keystore android/keystore/misbah-release.jks \
  -alias misbah -keyalg RSA -keysize 2048 -validity 10000
```

`android/keystore.properties`:

```properties
storeFile=keystore/misbah-release.jks
storePassword=...
keyAlias=misbah
keyPassword=...
```

## Install

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```
