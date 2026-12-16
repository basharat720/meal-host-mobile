import { publicApiRequest } from "./client";

/** What the server says is current — see the meal-host repo's
 * feature-docs/32-app-update-prompt.md. Nulls mean "don't prompt". */
export interface AppVersionInfo {
  latest_version: string | null;
  min_version: string | null;
  store_url: string;
}

export const appVersionService = {
  get: (platform: "android" | "ios"): Promise<AppVersionInfo> =>
    publicApiRequest<AppVersionInfo>(`app/version?platform=${platform}`),
};
