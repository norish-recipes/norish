---
slug: /privacy
title: Privacy policy
description: Learn how the Norish iPhone app and Demo Instance handle your data.
sidebar_position: 7
---

# Privacy policy

Norish is designed with privacy in mind. The iPhone app does not collect analytics, and you choose which server holds your data.

## Your data

The Norish iPhone app connects to the server you configure. Your data is managed by the server's administrator, never by the Norish project.

The Demo Instance is the only server operated by the Norish project. It uses a shared account and does not require personal information or allow individual account registration.

## Data stored on your device

The app stores your server address and sign-in session securely in your device's Keychain. It also keeps a local copy of your data and pending changes to support offline use.

## Device permissions

The app may request the following permissions, depending on the features you use:

- **Camera and photo library:** To capture or select images for recipes, imports, and other content, and to scan barcodes or read grocery photos in the Pantry.
- **Microphone and speech recognition:** To add foods to the Pantry or Groceries by speaking. On iPhone, speech recognition stays on your device. Your server may send the text to the administrator's AI provider; audio does not leave the iPhone. Spoken grocery names go to the server before Add so it can find their Store.
- **Notifications:** To notify you when cooking timers finish.
- **Local network:** To connect to a Norish server on your local network.

Grocery photos go to the administrator's AI provider, are read once, and neither the photo nor the names found are kept on the server. On the web, audio goes to the administrator's transcription provider and is not kept.

## Third-party services

The app may connect to external websites when loading images, opening links, or using a third-party sign-in provider. These services are subject to their own privacy policies.

When a member scans a barcode the server has not looked up before, the server sends that barcode to [Open Food Facts](https://world.openfoodfacts.org), with nothing about the member, and keeps the product's answer. Administrators can turn this off.

## Demo Instance

The Norish project operates a publicly accessible [Demo Instance](https://demo.norish.dev) for exploring Norish without setting up your own server.

All visitors share the same account. Any information you enter may be visible to other visitors until the instance is reset, which happens every hour.

Recipe imports may send data to the source website and an external AI provider. Grocery photos, spoken phrases and web voice clips may also go to an external provider.

**Do not enter personal or sensitive information into the Demo Instance.**

## Contact

If you have questions or concerns about privacy, please contact us through [GitHub Issues](https://github.com/norish-recipes/Norish/issues).
