# Product

<!-- impeccable:product-schema 1 -->

The Norish iPhone app. Read the root [PRODUCT.md](../../PRODUCT.md) first: its users, positioning, terminology, brand commitments and principles hold here. This file lists only what differs on iPhone.

## Platform

ios

## Users

The everyday household member, on the phone they cook and shop with. They connect to a server someone in the household may run for them. Server administration is secondary.

## Product Purpose

The household's recipes, meal plan, groceries and pantry in a native iPhone app. It is in beta on TestFlight.

## Operating Context

- In the kitchen and in the shop, sometimes without a connection.
- iPhone and iPhone Duo, closed and unfolded. There is no iPad layout.
- Outside the app: the Next meal and This week widgets, and a Live Activity for cooking timers.

## Capabilities and Constraints

- Works against a self-hosted server at an address the user enters. An older server can be too old for the app, which then asks for an update.
- Speech is recognised on the iPhone. An on-device model can read the spoken foods, and the user can switch it off.
- Uses the camera, photo library, microphone, notifications and local network, each asked for when a feature needs it.
- **Glass:** the web's no-glass rule ([ADR-0020](../../docs/adr/ui/0020-norish-does-not-fake-glass.md)) does not apply here. Glass comes only from native components.
- **Android:** a later goal, not a current target. iPhone comes first; avoid choices that could never work on Android.

## Product Principles

The root's three: one pattern per thing, hide the machinery, only show what you can act on. "One pattern" covers web and iPhone wording and behaviour; the controls themselves are iOS's own.

## Accessibility & Inclusion

- **Undecided:** which standard to meet.
- **Already required by specs:** Reduce Motion, Reduce Transparency, large text, dark mode and right-to-left layouts.
