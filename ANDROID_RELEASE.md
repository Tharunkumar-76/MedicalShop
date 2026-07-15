# Android release and app icon

## App icon with Android Asset Studio

1. Open the `android` folder in Android Studio.
2. In the Project view, right-click `app/src/main/res`.
3. Select **New > Image Asset**.
4. Choose **Launcher Icons (Adaptive and Legacy)**.
5. Use a simple medical cross or pharmacy mark as the foreground.
6. Use `#1565C0` as the background color and keep safe-zone padding enabled.
7. Keep the resource name `ic_launcher`.
8. Generate the adaptive, round, and legacy mipmap assets.
9. Confirm the manifest still references `@mipmap/ic_launcher` and
   `@mipmap/ic_launcher_round`.

## Release signing

Generate an upload key once and keep it outside the repository:

```powershell
keytool -genkeypair -v -storetype PKCS12 -keystore medical-shop-upload.keystore -alias medical-shop -keyalg RSA -keysize 2048 -validity 10000
```

Set these values in the user-level Gradle properties file
`$HOME/.gradle/gradle.properties`:

```properties
MEDICALSHOP_UPLOAD_STORE_FILE=C:/secure/medical-shop-upload.keystore
MEDICALSHOP_UPLOAD_STORE_PASSWORD=your_store_password
MEDICALSHOP_UPLOAD_KEY_ALIAS=medical-shop
MEDICALSHOP_UPLOAD_KEY_PASSWORD=your_key_password
```

When those values are absent, local release builds fall back to the template
debug key. Do not distribute that fallback build.

## Build the release APK

Prerequisites:

- `android/app/google-services.json` is present.
- `.env` contains `GEMINI_API_KEY`.
- `JAVA_HOME` points to Android Studio's JDK.
- Android SDK 36 is installed.

Windows PowerShell:

```powershell
cd android
.\gradlew.bat clean assembleRelease
```

macOS/Linux:

```bash
cd android
./gradlew clean assembleRelease
```

The APK is written to:

```text
android/app/build/outputs/apk/release/app-release.apk
```

For Play Store distribution, build an Android App Bundle with:

```powershell
.\gradlew.bat bundleRelease
```
