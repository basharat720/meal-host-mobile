import { publicApiRequest } from "./client";

/**
 * Home-screen promo banners, written and scheduled by admins in the website's
 * admin portal. The server returns only the ones running right now, in order.
 *
 * See feature-docs/17-home-banners.md, and the `meal-host` repo's
 * feature-docs/31-banners.md.
 */
export interface HomeBanner {
  id: number;
  eyebrow: string | null;
  heading: string;
  subtitle: string | null;
  badge_text: string | null;
  button_label: string | null;
  /** "#RRGGBB" */
  background_color: string;
  /** "#RRGGBB" */
  text_color: string;
  image_url: string | null;
  /** What Find Chefs searches for when tapped; null = display only. */
  search_keyword: string | null;
}

export const bannerService = {
  getHomeBanners: (): Promise<HomeBanner[]> =>
    publicApiRequest<HomeBanner[]>("banners?platform=mobile"),
};
