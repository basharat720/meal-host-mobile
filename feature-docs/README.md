# PakwanHus — Mobile App Feature Documentation

PakwanHus is an online marketplace for **home-cooked food**. This folder
explains **what the mobile app does**, written for anyone — no technical
background needed.

The app and the website share one backend and offer the same features, so this
folder does not restate them. For what a feature *does*, read the website's
own `feature-docs/` in the `meal-host-frontend` repo, or the backend's in
`meal-host`. **What lives here is what is different about the app**: how it is
navigated, what the phone can do that a browser cannot, and where the app is
currently behind the website.

## The two kinds of people who use the app

| Who | What they do |
| --- | --- |
| **Customer** | Browses kitchens and dishes, orders food, posts requests for dishes they want, reviews chefs |
| **Chef** | Publishes a menu, sets opening hours, accepts and fulfils orders, bids on customer requests, tracks earnings |

Admins are not part of the app — the admin portal is website-only, and
deliberately so.

One person can be both a customer and a chef on the same account and switch
between the two.

## Documents

| Document | What it covers |
| --- | --- |
| [Getting Around the App](01-getting-around-the-app.md) | The tab bars, which tab opens first, and the two separate areas for chefs and customers |
| [Accounts & Signing In](02-accounts-and-signing-in.md) | What signup asks for, email verification, and signing in with Google or Facebook |
| [Notifications & Opening a Link](03-notifications-and-links.md) | Push notifications, the badge on the app icon, and what happens when a link points at the app |
| [Location & Address Privacy](04-location-and-address-privacy.md) | When the app asks for your location, and how a chef's address is protected |
| [Where the App Differs from the Website](05-parity-with-the-website.md) | A current, honest list of what the website does that the app does not yet |
| [Order Chat in the App](06-order-chat.md) | The chat screen, keyboard handling, notification taps, and reconnecting after the app sleeps |
| [Delivery & Pickup in the App](07-ordering-zone-in-the-app.md) | When delivery is offered and when an order is pickup-only, and how the app confirms where you are without interrupting checkout |
| [The FoodPal Look in the App](08-the-foodpal-look-in-the-app.md) | The blue/orange/cream re-skin that brings the app onto the website's palette, and what it deliberately leaves alone |
| [Becoming FoodPal](09-becoming-foodpal.md) | The rename: new name, icon, splash and logo, why the app does not become a new download, and what keeps working |
| [Deleting Your Account](10-deleting-your-account.md) | Where Delete Account lives, what it removes, what stays on past orders, and when an in-flight order blocks it |
| [Chef Launch Details in the App](11-chef-launch-details.md) | CNIC first/last name, bank details and NTN status on the chef Profile tab, and what Save requires |
| [Choosing Your Delivery Address in the App](12-delivery-address-in-the-app.md) | One delivery location for the whole app, saved addresses, the map pin and the details step |
| [Order Cards in the App](13-order-cards-in-the-app.md) | The redesigned customer and chef order cards: status strip, Pal, progress bar, queues and search |
| [Paying with PayFast in the App](14-paying-with-payfast.md) | Paying online through PayFast at checkout, the two switches that control it (off in the app for now), and what happens when a payment fails |
| [Delivery Fee in the App](15-delivery-fee-in-the-app.md) | The delivery fee line at checkout, crossed out with "Delivery is free for now" until admins switch charging on |
| [Vouchers & Offers in the App](16-vouchers-in-the-app.md) | Applying a voucher code or an offer at checkout, the discount line, and the note on chef order cards |
| [Home Banners in the App](17-home-banners.md) | The swipeable promo banners on the home screen and how tapping one opens Find Chefs with a search filled in |
| [Update Prompt](18-update-prompt.md) | The "new version available" popup and the "update required" screen, and when the app checks |
| [Dish Search in the App](19-dish-search.md) | The Dishes row on the home tab search: every kitchen's matching dish with its price, and adding one straight to the cart |
| [App Analytics (switched off)](20-app-analytics.md) | Firebase Analytics and Meta purchase/install events for ad attribution: what they send, and the steps to switch them on |
| [Product Analytics](21-product-analytics.md) | How the app reports screens, searches, cart and checkout steps to PostHog, what is never sent, and the store privacy answers to update |
