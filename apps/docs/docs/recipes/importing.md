---
sidebar_position: 1
title: Recipe imports and exports
description: Import recipes from links, text, photos or archives, and export recipe archives.
---

# Recipe imports and exports

## From a link

In **Add Recipe**, choose **URL**, enter the link and select **Import**. You
can also paste the link into the dashboard search bar. In Chromium browsers,
allow clipboard access to get a prompt when you copy a link.

![Norish asking to import a copied link](/img/screenshots/import-clipboard-prompt.png)

Enable [video import](../configuration/ai-provider.md#video-import) to import links
from YouTube, Instagram or TikTok.

## From pasted text or photos

In **Add Recipe**, select **Paste** for plain text or
[JSON-LD](https://schema.org/Recipe). Select **Image** for up to 10 images
or PDF pages per recipe.

:::note
Plain text and images require an [AI provider](../configuration/ai-provider.md).
:::

## Import adjustments {#import-adjustments}

Norish can tidy every recipe you import before saving it. Turn adjustments on
under **Settings → Account → Import adjustments**, or in **Preferences** in the
iPhone app. They apply to links, pasted text and photos, but not to recipe
archives.

![The Import adjustments card in account settings](/img/screenshots/import-adjustments.png)

- **Simplify titles** shortens a title to the dish's plain name.
  "Authentic Japanese Katsudon" becomes "Katsudon", and "The Best Easy
  Chocolate Chip Cookies Ever" becomes "Chocolate Chip Cookies".
- **Translate** writes the title, description, notes, ingredients and steps in
  the language you chose under **Preferences → Language**. Amounts, units,
  temperatures and times stay as they are.
- **Convert units** shows the recipe in the system you chose under
  **Preferences → Measurements**. Amounts in ingredients and steps are rounded
  to what a kitchen measures, such as 5 g or ¼ cup. The original measurements
  are kept, and the recipe page can switch back to them. Choose a measurement
  system first; this switch is off until you do.

:::note
Simplifying and translating require an [AI provider](../configuration/ai-provider.md),
and are hidden when AI is off. An administrator can change how they work by
editing the **Import adjustment prompt** under **Settings → Admin → AI → Prompts**.
If an adjustment fails, the recipe is saved as it was imported.
:::

## Recipe archives {#recipe-archives}

:::warning
An import can overwrite recipes in your household. Norish matches by URL, or
by name if either recipe has no URL.
:::

In account settings, drop a file on **Import recipe archive**. Norish accepts
archives from Norish, Mela, Paprika, Mealie, Tandoor and Recipe Keeper. For
Recipe Keeper, use the `RecipeKeeper_….zip` file.

Uploads, including recipe archives, are refused if they exceed a full photo import or a video at the video size limit, whichever is larger.

An archive can contain up to 50,000 files, 2 GB unpacked and 100 MB per file.
Larger imports show "Archive too large". A server admin can raise the first two
limits with `ARCHIVE_MAX_FILES` and `ARCHIVE_MAX_UNPACKED_BYTES`, see
[Uploads](/configuration/server-runtime#uploads).

Choose **Export** under **Export recipe archive** to save all recipes you
can see, including photos and videos. Administrators can export all recipes
on the server under **General** in admin settings. Use a server backup to
preserve accounts, settings, meal plans and groceries.

For scripted imports, see the [API reference](../reference/api.mdx#recipeimporturl).
