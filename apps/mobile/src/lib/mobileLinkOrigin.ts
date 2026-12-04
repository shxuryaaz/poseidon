import Constants from "expo-constants";

const associatedOrigin = Constants.expoConfig?.extra?.hostedAppUrl;
const configured =
  process.env.EXPO_PUBLIC_HOSTED_APP_URL?.trim() ||
  (typeof associatedOrigin === "string" ? associatedOrigin.trim() : "");
const variant = Constants.expoConfig?.extra?.appVariant;
const scheme =
  variant === "development"
    ? "poseidon-dev"
    : variant === "preview"
      ? "poseidon-preview"
      : "poseidon";

/** Share within this app channel unless the owner configured a personal web deployment. */
export const mobileLinkOrigin = configured || scheme + "://";
