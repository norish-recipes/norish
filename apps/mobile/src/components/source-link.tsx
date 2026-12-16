import type { ReactNode } from "react";
import React from "react";
import { Text } from "react-native";
import * as WebBrowser from "expo-web-browser";

/** A link inside a line of text, opened in the in-app browser. */
export function SourceLink({
  url,
  className = "text-accent-text",
  children,
}: {
  url: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Text
      accessibilityRole="link"
      className={className}
      onPress={() => void WebBrowser.openBrowserAsync(url)}
    >
      {children}
    </Text>
  );
}
