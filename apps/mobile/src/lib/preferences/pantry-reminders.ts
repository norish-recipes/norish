import { Platform } from "react-native";

// Other Hidden Items controls preserve names they don't offer, including on older clients.
export const PANTRY_REMINDERS = "pantryExpiryReminders";
export const supportsPantryReminders = Platform.OS === "ios" && !Platform.isPad;
