# On-device models sit outside the AI Runtime

Speaking to the Pantry on an iPhone reads "two litres of milk best before Friday, a loaf of bread and six eggs" as foods, amounts and dates. Code reads the amounts and dates; telling foods apart where nobody says "and" ("milk bread eggs") needs a model. ADR-0015 sends every model request through the AI Runtime, and says a feature that bypasses it reopens that ADR. This one does: the iPhone's own model (Apple's Foundation Models, reached through a maintained library) names the foods in the sentence, also while the person is still talking, and it cannot go through the server.

**The AI Runtime owns every model request the server makes. A model that runs on the reader's own device makes no request and sits outside it.** Nothing it reads leaves the phone, so there is no egress to own, no provider to configure and no administrator switch that governs it: the server's AI settings do not reach it, and the reader switches it off as a Device Preference. Its instructions are fixed in the app's code, as a Decision's are (ADR-0035), not an administrator-editable Prompt. It lives in one place in the iPhone app; a feature there asks that place, never the AI SDK.

## Considered and rejected

- **Sending the iPhone's speech to the server's runtime.** The iPhone hears words on the device in every language it has, so its audio never needs to leave it, and the server could show nothing while the person is still talking.
- **Making the instructions a Prompt.** A Prompt is server configuration an administrator edits and tests against the server's model. The phone's model is a different, much smaller one the administrator never sees, and the phone would have to fetch the text before it could listen.
- **Hiding the microphone where there is no on-device model.** Speech becomes text on every iPhone; without the model the text is still read, split at "and" and commas, with its amounts and dates.

## Consequences

- Changing what the on-device model is told needs an app release, not a settings change.
- It answers food names only. Each must be in the words said, and every amount and date comes from the plain reading; words it leaves unexplained are shown as unused and its foods kept, because natural speech is full of them ("I've got some milk").
- Where the on-device model isn't ready, doesn't read the language or is switched off, the phrase's text goes to the server's AI through the AI Runtime, under a Prompt, if an administrator has AI on. So what is said can leave the phone as text, never as audio. Offline or without AI, the plain reading stands.
- The web has no on-device model: a phrase's audio goes to the server's transcription and its text to the server's AI, both through the AI Runtime.
