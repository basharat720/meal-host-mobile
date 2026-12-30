/**
 * Product analytics (PostHog): screens and the steps up to checkout. Orders,
 * payments and completed signups are reported by the server. See
 * feature-docs/21-product-analytics.md. (lib/analytics is the separate ad
 * attribution code.)
 *
 * Never send a name, email, phone or address. Event names, IDs and properties
 * must match the website's src/lib/productAnalytics.ts.
 *
 * Every call is a no-op when this build isn't tracked or anything throws.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import PostHog from "posthog-react-native";
import { API_BASE_URL } from "@/constants/config";

// Public by design; the website ships the same key.
const API_KEY = "phc_pkjmuAEezvKURJ3KB2fqJv7xsKZrnzrarex5pCGCJqZC";
// Must match the project's region: us.* or eu.*
const API_HOST = "https://eu.i.posthog.com";

type Environment = "production" | "development";

/** Follows the backend this build talks to. Null means "don't track". */
function environmentFor(apiUrl: string): Environment | null {
  if (__DEV__) return null;
  if (/^https:\/\/api\.foodpal\.co(\/|$)/.test(apiUrl)) return "production";
  if (/^https:\/\/mealhost-api-dev-[^/]+\.run\.app(\/|$)/.test(apiUrl)) return "development";
  return null;
}

const environment = environmentFor(API_BASE_URL);
const common = { environment, platform: Platform.OS };

function create(): PostHog | null {
  if (!environment) return null;
  try {
    const client = new PostHog(API_KEY, {
      host: API_HOST,
      customStorage: AsyncStorage,
      personProfiles: "identified_only",
      captureAppLifecycleEvents: true,
      // Only screens, app opens and the events below: nothing else is collected.
      enableSessionReplay: false,
      disableSurveys: true,
      preloadFeatureFlags: false,
      disableRemoteFeatureFlags: true,
      setDefaultPersonProperties: false,
      capturePushNotificationSubscriptions: false,
      // Added here, not with register(), so the very first event has them too.
      before_send: (event) =>
        event && { ...event, properties: { ...withoutUrlQueries(event.properties), ...common } },
    });
    return client;
  } catch {
    return null;
  }
}

/** A link that opened the app can carry a private code after its "?". */
function withoutUrlQueries<T extends Record<string, unknown> | undefined>(props: T): T {
  if (!props) return props;
  return Object.fromEntries(
    Object.entries(props).map(([key, value]) => [
      key,
      typeof value === "string" && /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
        ? value.split(/[?#]/)[0]
        : value,
    ]),
  ) as T;
}

const client = create();

// Stored identity loads from disk first; waiting keeps every call in order.
function withClient(run: (posthog: PostHog) => void): void {
  if (!client) return;
  client
    .ready()
    .then(() => run(client))
    .catch(() => undefined);
}

export type ProductEvents = {
  chef_viewed: { chef_id: number; page: "menu" | "profile" };
  dish_viewed: { dish_id: number; chef_id: number | null; price: number | null };
  search_performed: { query: string; results: number; page: "chefs" | "dishes" };
  added_to_cart: {
    dish_id: number;
    chef_id: number | null;
    price: number;
    quantity: number;
    has_variant: boolean;
  };
  checkout_started: {
    chef_id: number | null;
    value: number;
    item_count: number;
    order_type: "menu" | "custom";
  };
  signup_started: { role: "customer" | "chef" };
};

/** Some chef links carry the account's sign-in ID; only the number is sent. */
export const numericId = (id: unknown): number | null => {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function track<E extends keyof ProductEvents>(event: E, properties: ProductEvents[E]): void {
  withClient((posthog) => posthog.capture(event, properties));
}

export function trackScreen(name: string): void {
  withClient((posthog) => void posthog.screen(name));
}

/** Link this phone to an account. Sends the ID and roles, nothing else. */
export function identifyUser(user: {
  id: number | string;
  is_chef?: boolean;
  is_customer?: boolean;
}): void {
  // Same rule as the server's `distinct_id`: the two databases reuse IDs.
  const id = environment === "production" ? String(user.id) : `${environment}-${user.id}`;
  withClient((posthog) =>
    posthog.identify(id, {
      is_chef: !!user.is_chef,
      is_customer: !!user.is_customer,
      environment,
    }),
  );
}

/** Signed out: the next person on this phone starts as a new visitor. */
export function forgetUser(): void {
  withClient((posthog) => {
    if (posthog.getDistinctId() !== posthog.getAnonymousId()) posthog.reset();
  });
}
