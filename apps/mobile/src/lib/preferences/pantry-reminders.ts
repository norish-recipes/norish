import { Platform } from "react-native";

/** The Pantry's reminders, and their switch, are the iPhone app's alone. */
export const supportsPantryReminders = Platform.OS === "ios" && !Platform.isPad;
