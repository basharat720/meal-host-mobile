# App Analytics (switched off)

## What this feature is

To see which ads bring real orders and installs, the app can tell Google
Analytics (through Firebase) and Meta (Facebook/Instagram ads) when an order
is placed, the same way the website does, and let Meta count installs.

**It is built but switched off.** Today's builds contain none of the native
analytics code and send nothing. It switches on per build, once FoodPal's
Firebase, GA4 and Meta accounts are set up.

**No personal details are ever sent**: no name, phone number, email or
address. Only the order number, amounts, dish names and a few yes/no facts.

## What it sends once switched on

- **Firebase Analytics → GA4** (property 559446586):
  - installs and app opens (`first_open`, automatic);
  - a `purchase` event once per order on the order-placed screen, for cash
    and PayFast orders, with the same fields as the website: order number
    (`FP-1234`), value in PKR incl. delivery after any voucher, delivery fee,
    voucher code, menu or custom order, PayFast or cash, first order or not,
    and the dishes.
- **Meta App Events**: installs (automatic) and a Purchase with the same value
  in PKR, tagged with the order number.

The same order is never reported twice, even if the screen is reopened.

## How to switch it on

1. **Firebase console** (project **mealhost-dev**, which the app uses):
   Project settings → Integrations → Google Analytics → link to FoodPal
   property 559446586. Then download **GoogleService-Info.plist** for the iOS
   app `com.mealhost.mobile` and put it in the app's project root.
2. **Meta**: register the app at developers.facebook.com with the Play Store
   package `com.mealhost.mobile` (and the App Store id 6792812678), link it to
   the FoodPal ad account, and set `EXPO_PUBLIC_FACEBOOK_APP_ID` and
   `EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN`. (The same values switch on
   "Continue with Facebook".)
3. Install the native SDK:
   `npx expo install @react-native-firebase/app @react-native-firebase/analytics`
   (they were left out on purpose so builds without analytics stay unchanged).
4. Build with `EXPO_PUBLIC_APP_ANALYTICS=1`. That adds the Firebase config
   plugin, static frameworks on iOS (which the Firebase iOS SDK needs), the
   iOS plist, and turns on Meta's automatic install counting. Run a fresh
   prebuild, and test the iOS build fully: static frameworks change how every
   iOS library is linked.
5. Update the store privacy answers (Play Data safety, App Store privacy
   labels) to say the app shares purchase and device analytics with Google and
   Meta for advertising.

## How to check it works

Place a test order in the app. GA4 **DebugView** should show `purchase` with
the right order number and PKR value; Meta **Events Manager → Test events**
should show the Purchase and the install.

## In the code

`src/lib/analytics.ts` (switch, Firebase and Meta calls),
`src/lib/purchaseEvent.ts` (the payload, kept in step with the website's
`src/lib/purchaseTracking.ts`), `src/hooks/usePurchaseTracking.ts` (called on
the order-placed screen), and the `analyticsOn` block in `app.config.js`.
