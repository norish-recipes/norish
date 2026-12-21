---
# Hidden until the iPhone app ships on TestFlight.
draft: true
title: Use Norish on iPhone
description: Using the iOS app
sidebar_position: 4
---

# Use Norish on iPhone

## Connect to your server

Enter your server address and tap **Connect**. Example addresses: `https://demo.norish.app` or `http://localhost:3000`.

![Server address screen with a field and Connect button](/img/screenshots/mobile-server-address.png)

## Sign in or sign up

Choose a sign-in method. To connect to a different server, tap the server
name on the bottom of the sign-in screen.

![Sign in screen with email, password and server name](/img/screenshots/mobile-sign-in.png)

## Update your server

If you see **Update your server**, ask your administrator to update the server version.

![Update your server screen showing the installed and required versions](/img/screenshots/mobile-update-your-server.png)

## Widgets

The app comes with two widgets, one to vew your upcoming meal, and one to see the meal plan for the upcoming week.

![The Next meal and This week widgets on the Home Screen](/img/screenshots/mobile-widgets-calendar.png)

# Live activity

When starting a timer for the first time Norish asks permissions for live activity feed.
This way progress on the cooking timer is shown even when the app is closed.

## Sync groceries with Reminders

The app can keep your grocery list in step with a list in the Reminders app, in both
directions. Add, edit, check off or delete an item on either side and the other side follows.

1. Open the **Groceries** tab and tap the gear menu.
2. Choose **Sync with Reminders** and allow Reminders access when iOS asks.
3. Pick an existing Reminders list, or create a new **Norish Groceries** list.

The menu then shows **Reminders: _list name_**. Open it again to switch lists or choose
**Stop syncing**; stopping leaves the items on both sides as they are.

- Syncing runs when you return to the app and shortly after the grocery list changes. It does
  not run while the app is closed, so a change made in Reminders appears in Norish the next time
  you open it.
- Items with the same text on both sides are paired instead of duplicated when you first pick a list.
- If the same item changes on both sides between two syncs, the Norish list wins, because it is
  shared with your household.
- Deleting an item in Reminders deletes it from your household grocery list.
- Stores, recipes and repeats are not shown in Reminders; they stay in Norish.
- The sync is per device: each household member who wants it turns it on for themselves.
