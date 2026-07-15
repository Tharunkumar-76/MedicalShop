# Milestone 3 setup

## Gemini API

1. Create a Gemini API key in Google AI Studio.
2. Restrict the key to the Gemini API.
3. Copy `.env.example` to `.env`.
4. Set `GEMINI_API_KEY` in `.env`.
5. Rebuild the Android app after changing `.env`.

The key is excluded from Git. Android application packages can still be
reverse-engineered, so a backend proxy should hold the Gemini key before this
app is distributed beyond the shop owner's controlled devices.

## Camera

The Android camera permission is declared in `AndroidManifest.xml` and requested
at runtime. Captured bills are written only to the camera library's temporary
directory, processed by on-device ML Kit, and explicitly deleted afterward.
No image is uploaded to Firebase or retained by the app.
