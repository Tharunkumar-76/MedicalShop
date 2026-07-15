# Milestone 1 setup

## Project initialization

The current supported bare React Native command is:

```powershell
npx @react-native-community/cli@20.2.0 init MedicalShop --pm npm
```

The older requested command is retained here for reference, but its `init`
subcommand is deprecated:

```powershell
npx react-native@latest init MedicalShop --pm npm
```

## Firebase

1. Create a Firebase Android app with package name `com.example`.
2. Download its `google-services.json`.
3. Place it at `android/app/google-services.json`.
4. Enable Cloud Firestore in the Firebase console.

Offline persistence is enabled explicitly in `src/firebase/firebaseConfig.ts`
and is also the Android SDK default.

## Seed data

Authenticate the Admin SDK with Application Default Credentials:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS = "C:\secure\service-account.json"
$env:FIREBASE_PROJECT_ID = "your-firebase-project-id"
npm run seed:medicines -- .\data\medicines.csv
```

Supported CSV headings include:

```text
name,composition,manufacturer,mrp,purchase_price,stock_quantity,batch_no,expiry_date
```

Expiry dates should use `YYYY-MM-DD`. The script also accepts `DD/MM/YYYY`.
It writes at most 500 documents per atomic Firestore batch.
