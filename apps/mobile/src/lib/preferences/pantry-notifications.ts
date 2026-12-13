import { Platform } from "react-native";

/** The Pantry's notifications, and their switch, are the iPhone app's alone. */
export const supportsPantryNotifications = Platform.OS === "ios" && !Platform.isPad;
