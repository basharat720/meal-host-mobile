# Update Prompt

## What this feature is

When a newer FoodPal is in the Play Store or App Store, the app tells you,
so customers aren't left on an old version missing fixes and features.

## What you see

- **A new version is available:** a popup, *"A new FoodPal is here"*, with
  **Update now** (opens the store page) and **Later**. Tapping **Later** hides
  it until the *next* version comes out; it won't nag you about the same one
  again.
- **Your version is no longer supported:** *"Update required"*, with only
  **Update now**. It can't be closed, because this version would no longer
  work properly with FoodPal.
- If you're up to date, or the app can't reach FoodPal, nothing appears.

## When it checks

When the app opens (after the splash screen), and again when you come back to
it after a while (at most every 30 minutes).

## Who decides

FoodPal's team sets the latest and the minimum supported version on the
server, so no app update is needed to start prompting. See the `meal-host`
repo's feature-docs/32-app-update-prompt.md. The prompt only reaches people
who already have a version that includes it.
