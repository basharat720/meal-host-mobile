import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as Application from "expo-application";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";

import { appVersionService, type AppVersionInfo } from "@/services/appVersionService";
import { decideUpdatePrompt, type UpdatePrompt as PromptKind } from "@/lib/version";
import { colors, fonts, radius, spacing, typography } from "@/constants/theme";

const DISMISSED_KEY = "update_prompt_dismissed_version";
const RECHECK_AFTER_MS = 30 * 60 * 1000;

const installedVersion = (): string | null =>
  Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? null;

/**
 * Tells customers when a newer FoodPal is in the store — see
 * feature-docs/18-update-prompt.md. Checked on launch and when the app comes
 * back to the foreground (at most every 30 minutes). Any failure shows nothing.
 */
export function UpdatePrompt() {
  const [kind, setKind] = useState<PromptKind>(null);
  const [info, setInfo] = useState<AppVersionInfo | null>(null);
  const lastCheck = useRef(0);

  const check = useCallback(async () => {
    lastCheck.current = Date.now();
    try {
      const platform = Platform.OS === "ios" ? "ios" : "android";
      const [latest, dismissed] = await Promise.all([
        appVersionService.get(platform),
        AsyncStorage.getItem(DISMISSED_KEY),
      ]);
      setInfo(latest);
      setKind(decideUpdatePrompt(installedVersion(), latest, dismissed));
    } catch {
      // Offline or an old server: never block the app over this.
    }
  }, []);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && Date.now() - lastCheck.current > RECHECK_AFTER_MS) void check();
    });
    return () => sub.remove();
  }, [check]);

  if (!kind || !info) return null;
  const forced = kind === "force";

  const later = async () => {
    if (info.latest_version) await AsyncStorage.setItem(DISMISSED_KEY, info.latest_version).catch(() => {});
    setKind(null);
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={forced ? () => {} : later}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.icon}>
            <Ionicons name="sparkles" size={26} color={colors.primary} />
          </View>
          <Text style={styles.title}>{forced ? "Update required" : "A new FoodPal is here"}</Text>
          <Text style={styles.body}>
            {forced
              ? "This version of FoodPal is no longer supported. Please update to keep ordering."
              : "Update now for the latest improvements and fixes."}
          </Text>
          <Pressable
            onPress={() => Linking.openURL(info.store_url).catch(() => {})}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>Update now</Text>
          </Pressable>
          {!forced && (
            <Pressable onPress={later} hitSlop={8} accessibilityRole="button" style={styles.secondary}>
              <Text style={styles.secondaryText}>Later</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: "center",
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,3,213,0.08)",
    marginBottom: spacing.md,
  },
  title: {
    ...typography.lg,
    fontFamily: fonts.sansBold,
    fontWeight: "700",
    color: colors.foreground,
    textAlign: "center",
  },
  body: {
    ...typography.base,
    color: colors.mutedForeground,
    textAlign: "center",
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  primary: {
    alignSelf: "stretch",
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  primaryText: { ...typography.base, fontFamily: fonts.sansBold, fontWeight: "700", color: colors.primaryForeground },
  secondary: { marginTop: spacing.md, paddingVertical: spacing.xs },
  secondaryText: { ...typography.base, color: colors.mutedForeground },
  pressed: { opacity: 0.85 },
});
