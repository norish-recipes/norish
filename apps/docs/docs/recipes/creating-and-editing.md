---
sidebar_position: 2
title: Creating and editing recipes
description: The recipe form, with headings (#), recipe links (/) and step ingredients (@).
---

# Creating and editing recipes

Choose **Add Recipe**, or **Edit** in a recipe's menu. Enter one ingredient per
line, such as `200 g spaghetti` or `1–2 tbsp olive oil`. A size such as `large` or `small` stays in the ingredient name and is highlighted like a unit on the recipe page. Ranges scale and convert with the recipe. Add to Groceries uses the upper amount. Enter one step per row and drag to reorder.
Add photos to the recipe or to a step.

## The recipe page

On desktop, ingredients sit beside the steps and stay in view as you scroll. The photo and a **Steps** / **Info** switch sit on the right.

![The recipe page on desktop, with ingredients beside the photo and steps](/img/screenshots/recipe-page-desktop.png)

On a phone, use the **Ingredients**, **Steps** and **Info** tabs on the web or in the iPhone app. Swipe between tabs on a touch screen. On the unfolded iPhone Duo, ingredients sit beside the steps and Info.

![The recipe page on iPhone, with the Ingredients, Steps and Info tabs](/img/screenshots/mobile-recipe-tabs.png)

**Info** holds notes and your rating, nutrition, categories, cuisines and tags, origin, and the added by, cookbooks and source rows when available. The Source row shows the site's icon, which the server fetches automatically. Your stars appear beside the average rating and count. Tap a star to rate the recipe. The Cookbooks row shows three cookbooks; tap **+N more** to show the rest. A tab with nothing to show is left out.

In **Steps**, tap the ingredient line under a step to see its amounts.

## Search the Library

Library search offers Completions below the field and grey text after what you type. Click a Completion or press the forward arrow (→, or ← in right-to-left languages) at the end of the text to fill it. Tab moves focus, and Enter searches what you typed. Library search offers no Completions offline.

## Headings with `#`

Start an ingredient or a step with `#` to make it a heading, like
`# For the sauce`. Headings are not numbered as steps.

![A step section heading written with #](/img/screenshots/editor-section-heading.png)

## Recipe links with `/`

Type `/` in a step and pick a recipe to link to it.

![The / recipe autocomplete open over a step](/img/screenshots/editor-recipe-link-autocomplete.png)

## Step ingredients with `@` {#step-ingredients}

Type `@` in a step and pick an ingredient. Norish adds its name to the step
and shows a chip below it.

![The @ mention autocomplete, with chips beneath the step](/img/screenshots/editor-mention-chips.png)

Use **Link ingredient** to add a chip without editing the step. If Norish asks
for an amount, enter it or press Escape to use the full amount.

![Amount entry for a newly linked ingredient](/img/screenshots/editor-amount-ask.png)

Choose **Amount…** on the chip to change the quantity. Tap the chip to remove it.

![Amount entry on a chip beneath a step](/img/screenshots/editor-amount-entry.png)

Linked amounts scale with servings. **Link Ingredients to Steps** in the
recipe menu fills steps that have no links.

## Fill in recipe details with AI

With AI enabled, use the recipe's **⋯** menu for **Auto-tag**, **Detect
Allergies**, **Auto Categorize**, **Estimate Nutrition**, **Work Out Provenance**,
**Link Ingredients to Steps** or **Generate Picture**. **Detect Allergies**
requires household allergies, and **Generate Picture** needs an
[image provider](/configuration/ai-provider#image-generation).

These actions can replace categories, nutrition, provenance or the main
picture. [Automatic enrichment](/configuration/ai-provider#automatic-enrichment)
keeps details you entered or imported.

## Cookbooks

Use the recipe's quick actions to add it to a cookbook. Cookbooks follow
your server's recipe permissions.
Deleting a cookbook keeps its recipes. Deleting a recipe removes it from
every cookbook.
