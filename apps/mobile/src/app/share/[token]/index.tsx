import React from "react";
import { SharedLinkScreen } from "@/features/recipe/screens/shared-link-screen";
import { SharedCookbookPage } from "@/features/recipes/screens/cookbook-screen";

export default function SharedLinkRoute() {
  return <SharedLinkScreen Cookbook={SharedCookbookPage} />;
}
