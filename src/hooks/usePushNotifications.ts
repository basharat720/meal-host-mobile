import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { userService } from "@/services/userService";
import {
  registerForPushNotificationsAsync,
  mapNotificationUrlToRoute,
  extractUrl,
  setAppBadgeCount,
  PUSH_TOKEN_KEY,
} from "@/lib/pushNotifications";

const REREGISTER_AFTER_MS = 60 * 60 * 1000;
// Mirrors FCM_KEY in AuthContext, which is cleared on sign-out so the next
// user re-registers their own token.
const PUSH_USER_KEY = "fcm_registered";

export const NOTIFICATIONS_UNREAD_KEY = ["notifications", "unread"] as const;
export const NOTIFICATIONS_LIST_KEY = ["notifications", "list"] as const;

function navigateToUrl(url?: string | null) {
  const route = mapNotificationUrlToRoute(url);
  try {
    // Cast: typed routes can't express the dynamic string union here.
    router.push(route as never);
  } catch {
    router.push("/notifications" as never);
  }
}

/**
 * Central push-notification wiring. Mounted once, high in the tree, under the
 * auth + query providers. Handles:
 *  - registering the Expo push token whenever a user is logged in (dedup + resave
 *    on token/user change)
 *  - a foreground listener that keeps the unread badge fresh
 *  - a response listener that deep-links when the user taps a notification
 *  - the cold-start case: app launched from a killed state by tapping a push
 */
export function usePushNotifications(): void {
  const { dbUser } = useAuth();
  const queryClient = useQueryClient();
  const userId = dbUser?.id ?? null;
  const coldStartHandled = useRef(false);

  // Register the push token for the logged-in user on every launch, and again
  // whenever the app returns to the foreground (at most hourly). The backend
  // drops a token the moment Expo calls it stale, and an upsert is cheap, so
  // re-sending is what heals a phone that silently stopped getting pushes.
  // The token is still cached: sign-out needs it to unregister this device.
  const lastRegisteredAt = useRef(0);
  useEffect(() => {
    if (userId == null) {
      // Logged out — clear the stale OS app-icon badge.
      setAppBadgeCount(0);
      lastRegisteredAt.current = 0;
      return;
    }
    let cancelled = false;

    const register = async () => {
      const token = await registerForPushNotificationsAsync(true);
      if (!token || cancelled) return;
      try {
        await userService.saveFcmToken(userId, token);
        lastRegisteredAt.current = Date.now();
        await AsyncStorage.multiSet([
          [PUSH_TOKEN_KEY, token],
          [PUSH_USER_KEY, String(userId)],
        ]);
      } catch (err) {
        if (__DEV__) console.warn("[push] saveFcmToken failed:", err);
      }
    };

    void register();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && Date.now() - lastRegisteredAt.current > REREGISTER_AFTER_MS) {
        void register();
      }
    });

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [userId]);

  // Listeners live for the lifetime of the app session (independent of login,
  // so a tap always routes even mid-auth-transition).
  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener(() => {
      // A push arrived while the app is foregrounded — refresh the badge/list.
      queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_UNREAD_KEY });
      queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_LIST_KEY });
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const url = extractUrl(response.notification);
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_UNREAD_KEY });
        navigateToUrl(url);
      }
    );

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, [queryClient]);

  // Cold start: the app was launched by tapping a notification while killed.
  useEffect(() => {
    if (coldStartHandled.current) return;
    let cancelled = false;

    (async () => {
      const response = await Notifications.getLastNotificationResponseAsync();
      if (cancelled || coldStartHandled.current || !response) return;
      coldStartHandled.current = true;
      const url = extractUrl(response.notification);
      // Defer slightly so the root navigator is mounted before we push.
      setTimeout(() => navigateToUrl(url), 400);
    })();

    return () => {
      cancelled = true;
    };
  }, []);
}
