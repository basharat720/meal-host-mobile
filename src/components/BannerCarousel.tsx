import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import type { HomeBanner } from "@/services/api";
import { colors, fonts, radius, spacing } from "@/constants/theme";

const AUTO_ADVANCE_MS = 5000;
const BANNER_HEIGHT = 148;
const BADGE_BG = "#C6F432";
const BADGE_TEXT = "#1F2937";

/**
 * The swipeable promo row on Home. Each banner is drawn from the words an
 * admin typed (see the meal-host repo's feature-docs/31-banners.md). It sits
 * at the top of Find Chefs; tapping one hands its keyword to `onSearch`,
 * which runs that search on the same screen.
 *
 * See feature-docs/17-home-banners.md.
 */
export function BannerCarousel({
  banners,
  onSearch,
}: {
  banners: HomeBanner[];
  onSearch: (keyword: string) => void;
}) {
  // One full-width page per banner, paged natively, so a swipe always lands
  // exactly on a banner and no neighbour peeks in at the edge.
  const { width } = useWindowDimensions();
  const cardWidth = width - spacing.md * 2;

  const listRef = useRef<FlatList<HomeBanner>>(null);
  const [index, setIndex] = useState(0);
  // The timer reads the page from a ref, not state, so it never acts on a
  // stale value and has no side effects inside a state update.
  const indexRef = useRef(0);
  const touching = useRef(false);

  const goTo = useCallback((next: number, animated = true) => {
    indexRef.current = next;
    setIndex(next);
    listRef.current?.scrollToOffset({ offset: next * width, animated });
  }, [width]);

  // Back to the first banner when the list changes size (after a refresh).
  useEffect(() => {
    if (indexRef.current >= banners.length) goTo(0, false);
  }, [banners.length, goTo]);

  // Move on by itself, unless the customer is touching the row.
  useEffect(() => {
    if (banners.length < 2) return;
    const timer = setInterval(() => {
      if (touching.current) return;
      goTo((indexRef.current + 1) % banners.length);
    }, AUTO_ADVANCE_MS);
    return () => clearInterval(timer);
  }, [banners.length, goTo]);

  const onMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const page = Math.round(e.nativeEvent.contentOffset.x / width);
      indexRef.current = page;
      setIndex(page);
    },
    [width],
  );

  const open = useCallback(
    (banner: HomeBanner) => {
      const q = banner.search_keyword?.trim();
      if (q) onSearch(q);
    },
    [onSearch],
  );

  if (banners.length === 0) return null;

  return (
    <View style={styles.container}>
      <FlatList
        ref={listRef}
        horizontal
        pagingEnabled
        data={banners}
        keyExtractor={(b) => String(b.id)}
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => { touching.current = true; }}
        onScrollEndDrag={() => { touching.current = false; }}
        onMomentumScrollEnd={onMomentumEnd}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item }) => (
          <View style={{ width, paddingHorizontal: spacing.md }}>
            <BannerCard banner={item} width={cardWidth} onPress={open} />
          </View>
        )}
      />
      {banners.length > 1 && (
        <View style={styles.dots}>
          {banners.map((b, i) => (
            <View key={b.id} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

function BannerCard({
  banner,
  width,
  onPress,
}: {
  banner: HomeBanner;
  width: number;
  onPress: (banner: HomeBanner) => void;
}) {
  const color = banner.text_color;
  const tappable = Boolean(banner.search_keyword?.trim());
  const label = [banner.eyebrow, banner.heading, banner.subtitle, banner.badge_text].filter(Boolean).join(". ");

  return (
    <Pressable
      onPress={() => onPress(banner)}
      disabled={!tappable}
      accessibilityRole={tappable ? "button" : "image"}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.card,
        { width, backgroundColor: banner.background_color },
        pressed && styles.cardPressed,
      ]}
    >
      {banner.image_url ? (
        <Image source={{ uri: banner.image_url }} style={styles.image} contentFit="cover" transition={150} />
      ) : null}

      <View style={[styles.copy, banner.image_url ? styles.copyWithImage : null]}>
        {banner.eyebrow ? (
          <Text style={[styles.eyebrow, { color }]} numberOfLines={1}>
            {banner.eyebrow}
          </Text>
        ) : null}
        <Text style={[styles.heading, { color }]} numberOfLines={2}>
          {banner.heading}
        </Text>
        {banner.subtitle ? (
          <Text style={[styles.subtitle, { color }]} numberOfLines={1}>
            {banner.subtitle}
          </Text>
        ) : null}
        {tappable && banner.button_label ? (
          <View style={[styles.button, { backgroundColor: color }]}>
            <Text style={[styles.buttonText, { color: banner.background_color }]} numberOfLines={1}>
              {banner.button_label}
            </Text>
            <Ionicons name="arrow-forward" size={12} color={banner.background_color} />
          </View>
        ) : null}
      </View>

      {banner.badge_text ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText} numberOfLines={1}>
            {banner.badge_text}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: spacing.sm },
  card: {
    height: BANNER_HEIGHT,
    borderRadius: radius.xl,
    overflow: "hidden",
    padding: spacing.md,
    justifyContent: "center",
  },
  cardPressed: { opacity: 0.92 },
  image: {
    position: "absolute",
    right: -28,
    top: (BANNER_HEIGHT - 168) / 2,
    width: 168,
    height: 168,
    borderRadius: 84,
  },
  copy: { gap: 2, maxWidth: "100%" },
  copyWithImage: { maxWidth: "62%" },
  eyebrow: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: "uppercase",
    opacity: 0.9,
  },
  heading: {
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 24,
    textTransform: "uppercase",
  },
  subtitle: { fontFamily: fonts.sans, fontSize: 12, opacity: 0.92 },
  button: {
    marginTop: spacing.xs + 2,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.md - 4,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  buttonText: { fontFamily: fonts.sansBold, fontSize: 11, textTransform: "uppercase" },
  badge: {
    position: "absolute",
    top: spacing.sm + 2,
    right: spacing.sm + 2,
    backgroundColor: BADGE_BG,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
    transform: [{ rotate: "-6deg" }],
    maxWidth: 120,
  },
  badgeText: { fontFamily: fonts.sansExtraBold, fontSize: 14, color: BADGE_TEXT },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotActive: { width: 18, backgroundColor: colors.secondaryStrong },
});
