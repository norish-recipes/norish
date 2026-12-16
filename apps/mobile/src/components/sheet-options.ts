import type { NativeStackNavigationOptions } from "expo-router/native-stack";

/** A screen whose native header a `ModalHeader` fills: the stack's own, over the content. */
export const EDITOR_OPTIONS = {
  headerShown: true,
  headerTransparent: false,
  headerShadowVisible: false,
} as const satisfies NativeStackNavigationOptions;

/** Shared by both: a form sheet on the native glass, its header declared by `Sheet`. */
const FORM_SHEET = {
  ...EDITOR_OPTIONS,
  presentation: "formSheet",
  // Swiped down to close, even in a stack that turns its pages' swipe-back off.
  gestureEnabled: true,
  // The glass shows through the header, as through the rest of the sheet.
  headerStyle: { backgroundColor: "transparent" },
} as const satisfies NativeStackNavigationOptions;

/** Opens at 62% and expands by drag or by scrolling to the edge; `bottom: 0` makes the content
 *  fill the sheet at every detent. */
export const SHEET_OPTIONS = {
  ...FORM_SHEET,
  sheetGrabberVisible: true,
  sheetAllowedDetents: [0.62, 1],
  sheetInitialDetentIndex: 0,
  sheetExpandsWhenScrolledToEdge: true,
  contentStyle: { backgroundColor: "transparent", bottom: 0 },
} as const satisfies NativeStackNavigationOptions;

/** A list or search sheet: half height, and UIKit's full, opaque height on a drag of its header or
 *  while typing. Its list scrolls at either height instead of growing the sheet. */
export const SEARCH_SHEET_OPTIONS = {
  ...SHEET_OPTIONS,
  sheetAllowedDetents: [0.5, 1],
  sheetExpandsWhenScrolledToEdge: false,
} as const satisfies NativeStackNavigationOptions;

/** A sheet as tall as its content, resizing as its content grows or swaps; no detents. */
export const FIT_SHEET_OPTIONS = {
  ...FORM_SHEET,
  sheetGrabberVisible: false,
  sheetAllowedDetents: "fitToContents",
  contentStyle: { backgroundColor: "transparent" },
} as const satisfies NativeStackNavigationOptions;

/** One fixed height that does not drag, for the new API key's form and the key that replaces it. */
export const FIXED_SHEET_OPTIONS = {
  ...SHEET_OPTIONS,
  sheetGrabberVisible: false,
  sheetAllowedDetents: [0.62],
  sheetExpandsWhenScrolledToEdge: false,
} as const satisfies NativeStackNavigationOptions;

/** The full-screen media viewer and the barcode scanner: no header, faded in over the page, closed
 * only by its button. */
export const VIEWER_OPTIONS = {
  headerShown: false,
  presentation: "fullScreenModal",
  animation: "fade",
  gestureEnabled: false,
  statusBarStyle: "light",
  contentStyle: { backgroundColor: "transparent" },
} as const satisfies NativeStackNavigationOptions;
