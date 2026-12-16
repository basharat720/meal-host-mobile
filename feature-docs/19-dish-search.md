# Dish Search in the App

## What this feature is

Typing in the search bar on the home tab now shows **dishes** first, not only
kitchens. Search *biryani* and you see every kitchen's biryani near your
delivery location, side by side with its price, and can add one to your cart
right there. You no longer need to open kitchens one by one to compare.

## What you see

- A **Dishes** row appears under the search bar once you've typed at least two
  letters. It scrolls sideways and shows up to 20 dishes.
- Each card shows the dish, its kitchen, the price (or "From" the cheapest
  size), and a **+** button.
- Dishes from kitchens that are open come first, cheapest first. Dishes from
  kitchens that are closed right now come after, greyed out, and can't be
  added.
- The kitchens matching your search are listed underneath, as before.
- If no dish matches, the row isn't shown.

## Adding a dish

- **+** on a single-priced dish adds it to your cart.
- A dish with sizes or options opens its page so you can choose.
- Your cart holds one kitchen at a time. Adding from a different kitchen asks
  whether to switch, as it does everywhere else in the app.

The website's home page works the same way; see the `meal-host-frontend`
repo's feature-docs/02-finding-chefs-and-dishes.md.
