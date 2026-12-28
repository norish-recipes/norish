---
sidebar_position: 1
title: Groceries & pantry
description: Grocery lists, stores, aisles, prices and pantry ingredients.
---

# Groceries & pantry

In **Groceries**, use **View mode** to group the list **By Store** or **By Recipe**.

## Add ingredients for planned meals {#add-ingredients-to-groceries}

When you plan a recipe, choose its servings. You can change them later by opening the meal in the calendar and editing it. Opening the recipe from the meal shows it at those servings without changing the recipe.

![Editing a planned recipe on web, with the servings buttons](/img/screenshots/groceries-servings-web.png)
![Editing a planned recipe on iPhone, with the servings buttons](/img/screenshots/groceries-servings-iphone.png)

Planning a recipe opens the groceries panel by default. To add the ingredients automatically or skip the panel, change **After planning a recipe** in account preferences.

To add several meals, choose **Planned meals** in Groceries or **Add planned meals** in the calendar. Set **Days** to include 1 to 14 days. Your choice stays on this device. Choose **By meal** to select meals and their foods, or **By groceries** to select foods across meals. Open a meal or food to check its lines, change amounts or servings, and choose what to add. Foods in your Pantry appear separately. Choose **Add** when ready. Use **Undo** in the message to take the added groceries back.

![Planned meals selected for groceries on web](/img/screenshots/groceries-planned-meals-web.png)
![Planned meals selected for groceries on iPhone](/img/screenshots/groceries-planned-meals-iphone.png)

![Groceries grouped across planned meals on web](/img/screenshots/groceries-planned-foods-web.png)
![Groceries grouped across planned meals on iPhone](/img/screenshots/groceries-planned-foods-iphone.png)

Groceries added for a planned meal follow its servings: changing the meal updates open lines, while ticked lines stay as they are. Deleting an open line, renaming a line, changing its unit or removing its amount stops that food following the meal. Changing the number by hand keeps it following. Deleting a meal removes its open groceries for that meal.

## Pantry

The Pantry lists the foods your household has at home. When you add a recipe to groceries, Norish
leaves those foods off the list.

![The Pantry on web, with amounts and expiry dates on the food cards](/img/screenshots/pantry-page-web.png)
![The Pantry on iPhone, with a food that has run out and one that has expired](/img/screenshots/pantry-list-iphone.png)

### Add a food

Choose **Add to pantry**, or **Add items** on iPhone, and type the food with its amount and expiry date, such as
`2 kg flour 12/18/2026`. Norish fills in **Amount**, **Unit** and **Expiry date** as you type. You can
also fill in those fields yourself, or leave them empty.

Type the full date in your own language's format. In US English that is `12/18/2026`.

To add several foods at once, put commas between them, such as `bread, milk`. An amount or date
you enter applies to every food.

Below the field, **From your recipes** shows the foods your recipes use most. Choose **+** on one to
put it on the **To add** list as it is, which suits staples such as salt. Choose the food itself to
give it an amount, unit and expiry date first, then **Done**. Open a row on the list to change it,
or remove it. In a row, choose **Change** to pick another food or edit its name. Nothing is added
until you choose **Add to pantry** on the web, or **Add** on iPhone.

When you type a food, the tiles show the matching foods. A food none of them matches gets a tile of
its own, marked **Add as typed**.

The same foods appear under **From your recipes** below the Pantry. Choose one there to open
**Add to pantry** with it.

![Add to pantry, with three foods from your recipes on the To add list](/img/screenshots/pantry-add-web.png)
![The Add to pantry sheet on iPhone, with foods from your recipes](/img/screenshots/pantry-add-iphone.png)

### Scan a barcode

Choose the scan button beside the field and point the camera at a pack. When AI can read photos, the button is **Scan or take a photo**. On the web without a camera or HTTPS, choose **Pick or take a photo**. Scanning needs a connection. Photos already read can still be opened offline; a new photo needs a connection.

- With **Add multiple** off, one scan closes the camera and opens the food with its pack size filled
  in. Add the expiry date and choose **Done**.
- With **Add multiple** on, the camera stays open and each pack becomes a row under it. To count a
  second identical pack, take the first out of view, then scan the second.

The **Add multiple** switch is in the scanner. **Save** adds the rows that are ready and closes the
scanner once every pack has a food.

Each scan is one pack, at that pack's size. When Norish does not know a barcode, it asks
**Which food is this?**. A barcode still asking for its food stays on the list after **Save** until
you choose one. Choose **Change** on a scanned food if Norish picked the wrong one. Saving a
scanned pack teaches your household that barcode, so the next scan knows it at once.

A barcode nobody on your server has scanned before is looked up on
[Open Food Facts](https://world.openfoodfacts.org), unless your administrator
[turned that off](/configuration/ai-provider#ingredient-catalogue).

![Scanning pack after pack, with three foods under the camera](/img/screenshots/pantry-scan-web.png)

### Add groceries from a photo

In **Add to pantry**, open the scanner. Use the shutter to take a photo or the photo button to pick one. On the web, you can pick or take a photo over HTTP even when the live scanner is unavailable. Reading photos needs a connection and an AI provider that can read images.

Norish puts what it finds on the list. Select a box or its row to highlight both. Take or pick more photos to add to the same list. Check the rows and choose **Save**. Nothing is saved before then.

![A photo of groceries on web, with a box on each find and the bananas lit in the photo and on the list](/img/screenshots/pantry-photo-web.png)
![A photo of groceries on iPhone, with a box on each find and the bananas lit in the photo and on the list](/img/screenshots/pantry-photo-iphone.png)

### Speak {#speak-on-iphone}

In **Add to pantry**, choose the microphone and say what you bought, such as "two litres of milk and a dozen eggs". Choose the language button beside the microphone to change languages. It starts with the app's language and remembers your choice on this device. Speak one language at a time.

Your words appear as you speak on iPhone and after each phrase on the web. Words used for a food turn green. Check the rows and choose **Save**. If a part could not be heard or read, the listening view stays open with **Try again**. In the Pantry you can also say an expiry date, such as "milk best before Friday".

On iPhone, the On-device Model reads phrases when it is ready for the chosen language. Otherwise the server's AI reads them if available. Without either reader, Norish reads the words without AI. The On-device Model also works offline. Allow microphone and speech recognition access. Turn on Dictation and add the language under **Settings** > **General** > **Keyboard** if asked. To turn off the On-device Model, use **Use on-device AI** in **Settings** > **Preferences**.

On the web, speaking needs HTTPS, a connection and an administrator-configured transcription provider. If AI is unavailable, Norish reads the transcribed words without AI.

Norish reads dates in English, Dutch, German, French, Spanish, Italian, Portuguese, Danish, Norwegian and Swedish. In Polish, Czech, Russian, Ukrainian, Bulgarian and Arabic, it reads a day number and month after the word for "until". Check and correct the rows before saving.

![Speaking in Add to pantry on web, with milk, eggs and bananas on the To add list](/img/screenshots/pantry-speak-web.png)
![Speaking on iPhone, with milk, eggs and bananas on the To add list](/img/screenshots/pantry-speak-iphone.png)

### Use up and restock

Open a food to see its entries, one for each amount and expiry date. Choose **Used** when you finish
an entry. On an expired entry the button is **Thrown away**. **Undo** reverses your choice. Nothing
changes until you choose **Save**.

![The panel of a food with three entries on web](/img/screenshots/pantry-panel-web.png)
![The sheet of a food with three entries on iPhone](/img/screenshots/pantry-sheet-iphone.png)

A food has run out when you use up or throw away its last entry. It stays in the Pantry. Choose
**Restock** on its card when you have it again, enter the new amount and date, then choose **Save**.
If you no longer keep a food, open it and choose **Remove** beside **In your pantry**, then **Save**.

An entry is expired from the day after its date. Norish does not count expired entries, or foods
that have run out, as at home when you add a recipe to groceries.

Use the cart button on a food to add it to groceries. A food that has run out is added with the
amount it last had.

### Cook with what you have

Turn on the **Ingredients at home** filter in the Library to see the recipes you have ingredients
for. Recipes that use food expiring within a week come first, and their cards show which food it
is, such as "Expires tomorrow: milk". The rest follow, those with the largest share of their
ingredients at home first.

### Expiry reminders on iPhone

The iPhone app sends a notification at 09:00 the day before a food expires. Allow notifications
when the app asks. The reminders cover the Pantry as the app last loaded it, so open the app after
adding food on the web. To turn the reminders on or off, open **Settings**, then **Preferences**, and use
**Pantry expiry reminders**.

![An iPhone notification that milk expires tomorrow](/img/screenshots/pantry-notification-iphone.png)

## Add groceries

Open **Add Grocery** on the web or **Add groceries** on iPhone. With an empty field, **Your usuals** offers foods your household often adds. Choose one to put it on the list, or open **All your usuals** to see more.

Type foods separated by commas, such as `rice, milk`, or paste a list with one food per line. Check the rows and choose **Add**. Norish adds compatible units together, such as grams and kilograms.

![Your usuals in Add Grocery on web](/img/screenshots/groceries-usuals-web.png)
![Your usuals in Add groceries on iPhone](/img/screenshots/groceries-usuals-iphone.png)

![Several foods on the To add list on web](/img/screenshots/groceries-several-web.png)
![Several foods on the To add list on iPhone](/img/screenshots/groceries-several-iphone.png)

## Add groceries by speaking

In **Groceries** on the web, choose **Add items** or **Add Item** to open **Add Grocery**. On iPhone, open **Add groceries**. Choose the microphone. Speak as you would in the Pantry, then check the names, amounts and Stores before choosing **Add**. Norish suggests the Store where each grocery went before. You can change it on the row.

![Spoken groceries on web, each with the Store it goes to](/img/screenshots/groceries-speak-web.png)
![Spoken groceries on iPhone, each with the Store it goes to](/img/screenshots/groceries-speak-iphone.png)

## Stores and aisles

Open **Manage Stores** in the list menu and edit a Store to add aisles. Type
an aisle name and press Enter. Drag the aisle handles to put them in shopping
order.

![The store editor with an aisle list](/img/screenshots/groceries-aisles-editor.png)

Drag a grocery to another store or aisle, or set its **Aisle** when you edit it.
Norish remembers the aisle for that ingredient at that store. Deleting an aisle
leaves its groceries at the store it belongs to.

## Prices

In **Manage Stores**, paste the shop's homepage or a search page into
**Shop link**. If the test finds no products when you save, check
**Search Address** and use `{query}` where the grocery name goes.

![A shop link and the search address derived from it](/img/screenshots/groceries-store-link.png)

## Clearing your groceries

Choose **Clear list** from the list menu to empty the list. To empty just
one Store or recipe group, use **Clear all** in that heading's menu.
Choose **Delete done** to remove only checked items.

![A Store menu with Delete done and Clear all](/img/screenshots/groceries-clear-store-menu.png)

Choose **Undo** in the message after clearing to restore the groceries. Deleting a single line has no Undo. Your Stores and recipes stay in Norish.

![A message on web that two groceries were cleared, with Undo](/img/screenshots/groceries-undo-web.png)
![A message on iPhone that two groceries were cleared, with Undo](/img/screenshots/groceries-undo-iphone.png)

To keep the screen on while shopping, turn on **Keep screen on** in the list menu. The setting is remembered on this device and holds while Groceries is in front. On the web, the switch appears where the browser supports it.

![The list menu on web, with Keep screen on turned on](/img/screenshots/groceries-keep-screen-on-web.png)
