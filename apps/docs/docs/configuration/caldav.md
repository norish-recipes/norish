---
sidebar_position: 9
title: CalDAV
description: Sync meal plans with a CalDAV calendar.
---

# CalDAV

In **Settings**, open **CalDAV** to sync meal plans with an external calendar.

## Set up a connection

Enter the **Server URL**, **Username** and **Password**, then select **Test**.
Choose a **Calendar** and select **Save**. If the test reports an untrusted
certificate, see [Private certificates](./server-runtime.md#private-certificates).

If your CalDAV server is on your home network, an administrator must first turn on
**Allow private addresses** in the [page renderer settings](./parser.md).

Set meal times in **Advanced settings** using `HH:MM-HH:MM`.

## Manage sync

Use the switch under **CalDAV configuration** to pause or resume syncing.
Check **Sync status** for errors or select **Sync now** to run a sync.

Choose **Edit** to change the connection or **Delete** to remove it. Select
**Delete synced events** if you also want to remove events Norish created.
