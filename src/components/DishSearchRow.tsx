import React, { useEffect, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { DishCard } from "@/components/DishCard";
import { dishService } from "@/services/dishService";
import type { FoodListing } from "@/services/types";
import { getListingStartingPrice } from "@/lib/listingVariants";
import { sortDishResults } from "@/lib/dishSearch";
import { colors, fonts, spacing, typography } from "@/constants/theme";

const MAX_DISHES = 20;
const CARD_WIDTH = 170;

interface Props {
  /** The debounced search text. Under two characters shows nothing. */
  query: string;
  origin: { lat: number; lon: number } | null;
  radiusKm: number;
}

const isVeg = (d: FoodListing) =>
  (d.dietary_tags ?? []).some((t) => t.code === "VEG" || t.code === "VEGETARIAN" || t.code === "VEGAN");

/**
 * "Dishes" at the top of the home search results: every matching dish from
 * every nearby kitchen, cheapest open ones first, each addable to the cart.
 * Issue #18; see feature-docs/19-dish-search.md. Renders nothing while
 * loading, on failure, or with no match.
 */
export function DishSearchRow({ query, origin, radiusKm }: Props) {
  const [dishes, setDishes] = useState<FoodListing[]>([]);
  const lat = origin?.lat;
  const lon = origin?.lon;

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setDishes([]);
      return;
    }
    let cancelled = false;
    dishService
      .searchFood({
        query: q,
        limit: 50,
        enforce_availability: false,
        ...(lat != null && lon != null ? { lat, lon, radius_km: radiusKm } : {}),
      })
      .then((rows) => {
        if (!cancelled) setDishes(sortDishResults(rows).slice(0, MAX_DISHES));
      })
      .catch(() => {
        if (!cancelled) setDishes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [query, lat, lon, radiusKm]);

  if (dishes.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.title} numberOfLines={1}>
        Dishes matching “{query.trim()}”
      </Text>
      <FlatList
        horizontal
        data={dishes}
        keyExtractor={(d) => String(d.id)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        ItemSeparatorComponent={() => <View style={{ width: spacing.sm }} />}
        renderItem={({ item: d }) => (
          <DishCard
            id={String(d.id)}
            name={d.title}
            description={d.description}
            price={getListingStartingPrice(d) ?? 0}
            image={d.images?.find((i) => i.is_primary)?.image_url ?? d.images?.[0]?.image_url ?? ""}
            chefId={String(d.chef_id)}
            chefName={d.chef_name || "Home Chef"}
            isVeg={isVeg(d)}
            hasVariants={d.has_variants}
            preparationTimeMinutes={d.preparation_time_minutes}
            isChefOffline={d.chef_is_available === false}
            cuisineTypes={d.cuisine_types}
            width={CARD_WIDTH}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  title: {
    ...typography.md,
    fontFamily: fonts.sansBold,
    fontWeight: "700",
    color: colors.foreground,
    marginBottom: spacing.sm,
  },
  row: { paddingRight: spacing.md },
});
