/**
 * App analytics for ad attribution (issues #25/#26): Firebase Analytics
 * (linked to GA4) and Meta App Events. SWITCHED OFF unless the build sets
 * EXPO_PUBLIC_APP_ANALYTICS=1 — see feature-docs/20-app-analytics.md.
 *
 * Every call is a no-op while off, when a native SDK isn't in the build, or
 * if anything throws: analytics must never break ordering.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FACEBOOK_APP_ID } from "@/constants/config";
import type { Order } from "@/services/types";
import { buildPurchaseEvent } from "@/lib/purchaseEvent";

export const ANALYTICS_ENABLED = process.env.EXPO_PUBLIC_APP_ANALYTICS === "1";
// app.config.js adds the Meta SDK only with both values set.
const META_IN_BUILD =
  FACEBOOK_APP_ID !== "" && !!process.env.EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN;

type Firebase = { logEvent: (name: string, params?: Record<string, unknown>) => Promise<void> };

let firebase: Firebase | null | undefined;
function getFirebase(): Firebase | null {
  if (firebase !== undefined) return firebase;
  firebase = null;
  if (!ANALYTICS_ENABLED) return null;
  try {
    // Optional: installed only when analytics is switched on. Expo's Metro
    // config allows a missing module inside try/catch.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@react-native-firebase/analytics");
    const factory = mod.default ?? mod;
    firebase = typeof factory === "function" ? (factory() as Firebase) : null;
  } catch {
    firebase = null;
  }
  return firebase;
}

let metaReady = false;
function getMeta() {
  if (!ANALYTICS_ENABLED || !META_IN_BUILD) return null;
  try {
    const fb = require("react-native-fbsdk-next") as typeof import("react-native-fbsdk-next");
    if (!metaReady) {
      // Auto-init is off in app.config.js (Facebook login predates this), so
      // start the SDK ourselves; with autoLogAppEvents on it then counts installs.
      fb.Settings.initializeSDK();
      metaReady = true;
    }
    return fb;
  } catch {
    return null;
  }
}

/** Call once at startup so Meta can count the install / app open. */
export function initAnalytics(): void {
  getMeta();
  getFirebase();
}

const SENT_KEY = "analytics_purchase_tracked";

async function alreadySent(): Promise<number[]> {
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(SENT_KEY)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === "number") : [];
  } catch {
    return [];
  }
}

/** Report a placed order once. Returns true when it was sent now. */
export async function trackPurchase(order: Order, opts: { newCustomer: boolean }): Promise<boolean> {
  if (!ANALYTICS_ENABLED) return false;
  const sent = await alreadySent();
  if (sent.includes(order.id)) return false;
  const event = buildPurchaseEvent(order, opts);
  try {
    await getFirebase()?.logEvent("purchase", event as unknown as Record<string, unknown>);
  } catch {
    // ignore
  }
  try {
    getMeta()?.AppEventsLogger.logPurchase(event.value, event.currency, {
      fb_order_id: event.transaction_id,
      fb_content_type: event.order_type,
    });
  } catch {
    // ignore
  }
  try {
    await AsyncStorage.setItem(SENT_KEY, JSON.stringify([...sent, order.id].slice(-50)));
  } catch {
    // ignore
  }
  return true;
}
