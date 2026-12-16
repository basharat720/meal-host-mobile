import type { FoodListing } from "@/services/types";

/** What a dish costs for comparison: its price, or the cheapest option's. */
export const comparablePrice = (d: Pick<FoodListing, "price" | "starting_price">): number | null =>
  d.starting_price ?? d.price ?? null;

/**
 * Order for the home search's Dishes row (the website's feature-docs/02; kept in step with meal-host-frontend/src/lib/dishSearch.ts): open kitchens
 * first, cheapest first within each group, unpriced dishes last. Stable.
 */
export function sortDishResults<T extends Pick<FoodListing, "price" | "starting_price" | "chef_is_available">>(
  dishes: T[],
): T[] {
  return dishes
    .map((d, i) => ({ d, i }))
    .sort((a, b) => {
      const openA = a.d.chef_is_available === false ? 1 : 0;
      const openB = b.d.chef_is_available === false ? 1 : 0;
      if (openA !== openB) return openA - openB;
      const pa = comparablePrice(a.d);
      const pb = comparablePrice(b.d);
      if (pa == null && pb != null) return 1;
      if (pb == null && pa != null) return -1;
      if (pa != null && pb != null && pa !== pb) return pa - pb;
      return a.i - b.i;
    })
    .map(({ d }) => d);
}
