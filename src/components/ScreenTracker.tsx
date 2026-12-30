import { useEffect } from "react";
import { usePathname, useSegments } from "expo-router";
import { trackScreen } from "@/lib/productAnalytics";

/**
 * Reports each screen visited to PostHog by its route name ("dish/[id]"), so
 * no ID is sent. The path is watched too: going from one dish to another is a
 * new visit to the same screen.
 */
export function ScreenTracker() {
  const screen = useSegments().join("/") || "index";
  const pathname = usePathname();
  useEffect(() => trackScreen(screen), [screen, pathname]);
  return null;
}
