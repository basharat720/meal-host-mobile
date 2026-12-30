# Product Analytics (PostHog)

## What this feature is

FoodPal uses PostHog to see how people use the app: which screens they visit,
where they give up between looking at a dish and paying, and which searches
find nothing. Customers and chefs see no difference.

It uses the same event names and the same account numbers as the website, so
someone who browses on the website and orders in the app is counted as one
person. The website's version is in the `meal-host-frontend` repo,
feature-docs/30-product-analytics.md.

This is separate from the Firebase and Meta ad tracking in
[App Analytics](20-app-analytics.md), which is still switched off.

## What is recorded in the app

- **App installed, updated, opened and put in the background**
- **Screens**, by their general name (for example *dish*), not which one
- **Chef viewed** and **dish viewed**
- **Search**: the words typed and how many results they found, once the person
  stops typing
- **Added to cart**: the dish, its price and the quantity
- **Checkout started**: the number of items and the value
- **Signup started**: when someone begins filling in the signup form. People
  who sign up with Google skip the form, so they appear only as a completed
  signup.

Each event is marked *ios* or *android*.

Completed signups, orders, payments, cancellations and deliveries are reported
by FoodPal's server, for every app version, including ones already installed.
See the `meal-host` repo, feature-docs/34-product-analytics.md.

## Privacy

- A signed-in person is known to PostHog only by their account number and
  whether they are a customer or a chef. Their name, email, phone number and
  address are never sent.
- There are no screen recordings, and individual taps are not collected.
- It doesn't use the advertising ID or follow people across other apps, so
  iPhone shows no tracking question.
- Signing out ends the link between the phone and the account.

If PostHog can't be reached, the app works as normal.

## Where it runs

Only in release builds: *production* when the app talks to api.foodpal.co and
*development* when it talks to the dev server. It is always off while
developing, and with a local server. Nothing needs setting; it follows
`EXPO_PUBLIC_BACKEND_API_URL`. Reports should be filtered to *production*.

It has no native code of its own, but installed apps get it only through a new
App Store / Play Store version.

## Before releasing to the stores

Update the privacy answers in both stores:

- **App Store Connect → App Privacy:** *Product Interaction*, *Search History*,
  *User ID* and *Device ID*, used for *Analytics*, linked to the user, **not**
  used for tracking.
- **Play Console → Data safety:** *App interactions*, *In-app search history*,
  *User IDs* and *Device or other IDs*, collected for *Analytics*, encrypted in
  transit.
