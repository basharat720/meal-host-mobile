import React, { useCallback, useEffect, useState } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useFonts } from "expo-font";
// Imported per weight rather than from the package root: the root re-exports
// all 18 Poppins weights and Metro bundles every one of them (37 .ttf files)
// even though the app uses five.
import { Poppins_400Regular } from "@expo-google-fonts/poppins/400Regular";
import { Poppins_500Medium } from "@expo-google-fonts/poppins/500Medium";
import { Poppins_600SemiBold } from "@expo-google-fonts/poppins/600SemiBold";
import { Poppins_700Bold } from "@expo-google-fonts/poppins/700Bold";
import { Poppins_800ExtraBold } from "@expo-google-fonts/poppins/800ExtraBold";
import { AuthProvider } from "@/contexts/AuthContext";
import { CartProvider } from "@/contexts/CartContext";
import { FavoritesProvider } from "@/contexts/FavoritesContext";
import { DeliveryLocationProvider } from "@/contexts/DeliveryLocationContext";
import { ToastProvider } from "@/components/ui/Toast";
import { I18nProvider } from "@/i18n/context";
import { colors } from "@/constants/theme";
import { AnimatedSplash } from "@/components/AnimatedSplash";
import { FloatingCart } from "@/components/FloatingCart";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { UpdatePrompt } from "@/components/UpdatePrompt";
import { ScreenTracker } from "@/components/ScreenTracker";
import { configureNotificationHandler } from "@/lib/pushNotifications";
import { initAnalytics } from "@/lib/analytics";

// Keep native splash visible until we're ready to show our animated one
SplashScreen.preventAutoHideAsync().catch(() => {});

// Configure foreground notification behaviour once, at module load, before any
// notification can be delivered.
configureNotificationHandler();

// App analytics: a no-op unless the build switches it on (feature-docs/20).
initAnalytics();

/**
 * Mounts the push-notification wiring. Must live UNDER AuthProvider (needs the
 * logged-in user) and the QueryClientProvider (invalidates the unread badge).
 */
function PushNotificationsGate() {
  usePushNotifications();
  return null;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 2, staleTime: 30_000 },
  },
});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  });

  const [splashDone, setSplashDone] = useState(false);

  // Once fonts are ready, hide the native splash — our JS animated splash takes over
  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded]);

  const handleSplashComplete = useCallback(() => setSplashDone(true), []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
       {/* Android is edge-to-edge (forced from RN 0.81), so adjustResize no
           longer shrinks the window for the keyboard; every keyboard-aware
           view comes from react-native-keyboard-controller instead. */}
       <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <I18nProvider>
            <AuthProvider>
              <CartProvider>
               <FavoritesProvider>
               <ToastProvider>
               {/* Under Auth (saved addresses are per account) and Toast (the
                   address screens confirm with one). */}
               <DeliveryLocationProvider>
                <StatusBar
                  style={splashDone ? "dark" : "light"}
                  backgroundColor={splashDone ? colors.background : colors.primary}
                />
                <PushNotificationsGate />
                <ScreenTracker />
                {fontsLoaded && (
                  <Stack screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="(auth)" />
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="(chef)" />
                    <Stack.Screen name="chef/[id]" options={{ headerShown: false }} />
                    <Stack.Screen name="my-requests/[id]" options={{ headerShown: false }} />
                    <Stack.Screen name="notifications" options={{ headerShown: false }} />
                    {/* Favorites also has a customer tab; this route is how the
                        chef area reaches the same screen. */}
                    <Stack.Screen name="favorites" options={{ headerShown: false }} />
                    <Stack.Screen name="vouchers" options={{ headerShown: false }} />
                    {/* One order's chat, reached from an order card or a
                        new-message notification. */}
                    <Stack.Screen name="order-chat/[id]" options={{ headerShown: false }} />
                    {/* Reached from Profile; the same screen for customers and
                        chefs, since one account sits behind both. */}
                    <Stack.Screen name="delete-account" options={{ headerShown: false }} />
                  </Stack>
                )}
                {fontsLoaded && <FloatingCart />}
                {fontsLoaded && !splashDone && (
                  <AnimatedSplash onComplete={handleSplashComplete} />
                )}
                {/* After the splash, so the prompt never hides behind it. */}
                {fontsLoaded && splashDone && <UpdatePrompt />}
               </DeliveryLocationProvider>
               </ToastProvider>
               </FavoritesProvider>
              </CartProvider>
            </AuthProvider>
          </I18nProvider>
        </QueryClientProvider>
       </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
