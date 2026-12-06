<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/5d1a579a-cce4-4c7c-b5c6-634c06524b47

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Android app

`android/` holds the offline Android build of the reader: the book, its nine
MP3 recordings and the Arabic fonts ship inside the APK, and chapters without
a recording are read aloud by the device's Arabic speech engine through a
small JS bridge.

```bash
./android/build-web.sh
cd android && ANDROID_HOME=$HOME/android-sdk ./gradlew assembleRelease
```

Output: `android/app/build/outputs/apk/release/app-release.apk`.
See [android/README.md](android/README.md) for signing and installation.
