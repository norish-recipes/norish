declare module "*.svg" {
  import type React from "react";
  import type { SvgProps } from "react-native-svg";
  const content: React.FC<SvgProps>;
  export default content;
}

// Reached only through @norish/trpc's emitted server types; never bundled.
declare module "heic-convert";

// Metro resolves a photo to its @2x or @3x file and hands back the asset's id.
declare module "*.jpg" {
  const source: number;
  export default source;
}
