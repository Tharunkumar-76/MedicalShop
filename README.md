# Medical Shop

Android-only React Native application for medicine inventory, quick sales,
supplier bill import, sales reporting, and stock/expiry alerts.

## Counter workflow

The app is organized into four large bottom tabs:

- **Home** — scan-to-sell, scan-to-add, today sales, Khatha, low stock and expiry.
- **Sell** — medicine search/scanning, one cart-first bill, paid/credit/part-paid checkout, customer returns and Khatha.
- **Stock** — medicine/pack scanning, supplier bill capture, inventory, reorder suggestions, supplier returns and disposal.
- **More** — reports, distributors, sales/scan history, stock audit and settings.

## Medicine scanning

- Home → **Scan Barcode** reads EAN, UPC, Code 128/39, ITF, Data Matrix and QR
  codes continuously with the native ML Kit scanner.
- A successful scan vibrates, performs an exact Firestore lookup and opens the
  medicine sale sheet. Unknown codes can be sent directly to **Add Stock** with
  the barcode already filled in.
- JSON QR payloads and URLs are parsed for common identifiers such as `gtin`,
  `barcode`, `product_id` and `code`; plain product IDs are used directly.
- The `scanHistory` collection records found and missing scans. It is available
  from Home → **Scan History** and remains compatible with Firestore offline
  persistence.

The app keeps data access behind services in `src/services`. Inventory lives in
`medicines`, batch stock in `medicines/{medicineId}/batches`, scans in
`scanHistory`, sales in `sales`, purchase invoices in `purchaseInvoices`, and
shop-wide defaults in `appSettings/shop`. Sales use earliest-expiry-first batch
deduction. Barcode creation and edits reject duplicates before saving.

Additional accounting collections are append-oriented:

- `customers` stores phone-identified Khatha customers and their current balance.
- `khathaTransactions` records credit sales, repayments and adjustments with bill allocations.
- `inventoryMovements` records every audited stock in/out operation.
- `returns` stores customer and supplier returns.
- `disposals` stores expired/damaged stock disposal and reversals.
- `purchaseOrderDrafts` stores supplier-grouped reorder drafts and progress.

Legacy name-only dues remain visible in Khatha and must be linked once to a
verified 10-digit phone number. Return and disposal records are corrected using
reversal entries rather than deletion.

## Reorder calculation

Reorder suggestions use non-expired batch stock and net recent sales. Defaults
are a 30-day sales window, 7-day supplier lead time and 7 safety-stock days.
Suggestions are rounded to a full configured pack and grouped by preferred
supplier. All three periods and the default operator name are editable in
Settings.

## Requirements

- Node.js 22.11 or newer
- Android Studio with Android SDK 36
- JDK 17 with `JAVA_HOME` configured
- A Firebase Android app using package name `com.example`

## Start

1. Follow [MILESTONE_1_SETUP.md](./MILESTONE_1_SETUP.md) to add Firebase
   configuration.
2. Follow [MILESTONE_3_SETUP.md](./MILESTONE_3_SETUP.md) to configure bill
   scanning and Gemini parsing.
3. Install dependencies with `npm install`.
4. Start Metro with `npm start`.
5. In another terminal, run `npm run android`.

For app icons, release signing, ProGuard, and APK creation, see
[ANDROID_RELEASE.md](./ANDROID_RELEASE.md).

## Quality checks

```powershell
npm run typecheck
npm run lint
npm test -- --runInBand
```

The app uses the native `@react-native-firebase` SDK. Firestore persists data
offline on Android and synchronizes queued writes when connectivity returns.
`npm install` also applies a small Windows CMake staging-path patch required by
the VisionCamera barcode module when the repository is located in a long path.
