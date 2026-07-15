# Pharmacy Firebase setup

The repository now contains the shop-scoped Firestore rules, indexes and emulator configuration.

Before production distribution:

1. Create a dedicated Firebase project for Velangini Medicals.
2. Register the Android application with package ID `in.velanginimedicals.pharmacy`.
3. Download the generated `google-services.json` into `android/app/`.
4. Change `namespace`, `applicationId`, and the Kotlin package from the temporary `com.example` values to `in.velanginimedicals.pharmacy`.
5. Enable Anonymous Authentication, App Check Play Integrity, Crashlytics and Firestore.
6. Deploy `firestore.rules` and `firestore.indexes.json`.
7. Create the first owner membership under `shops/velangini-medicals/members/{anonymousUid}` with `role: owner` and `active: true`.

The current checked-in Firebase configuration remains unchanged so local builds do not silently point at a new project before the Console setup is complete.
