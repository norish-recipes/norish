# A YouTube video is a link on the recipe, not a Recipe Video

A cook can attach one YouTube video to a recipe, and it leads the recipe's hero, ahead of every photo and uploaded video. **It is stored as the video's 11-character id in a nullable `recipes.youtube_video_id` column, not as a `recipe_videos` row.** Nothing is downloaded, stored or served by Norish. The editors accept any common YouTube link (watch, youtu.be, Shorts, embed, live), reduce it to the id before saving, and the contract refuses anything that is not an id. Nothing plays by itself: until the reader presses play, the web shows YouTube's still and loads no player, and the press starts the privacy-enhanced `youtube-nocookie.com` player in place. The mobile app opens the video in YouTube instead.

## Considered Options

- **A `recipe_videos` row whose `video` is a YouTube URL.** It would have reused ordering, the editor's media strip and the hero, but every consumer of that column treats it as a stored file: deleting a video unlinks it, a Recipe Archive copies it into the zip, a share link rewrites it to the share's media address, and media cleanup reconciles it against the uploads folder. Each of those would need a "but not if it's YouTube" branch, and a missed one deletes, exports or rewrites a URL as if it were a file. Rejected.
- **Storing the pasted URL.** A URL carries tracking parameters and timestamps and comes in a dozen shapes, all of which every reader would have to parse again. Rejected: the id is the only part that identifies the video, and it builds every address the apps need.
- **An inline player on mobile through `react-native-webview`.** It would match the web, but it adds a native dependency and so a new development build for every contributor. Rejected for now: opening YouTube needs nothing new, and the hero page can switch to an inline player later without touching the stored data.

## Consequences

- A recipe holds at most one YouTube video. Allowing several would make this a gallery of its own, which reopens this ADR.
- The id travels wherever the recipe's text fields do: the full recipe, share links (where it needs no rewriting, being no file) and Recipe Archives, through the insert schema. The library dashboard omits it, because a card shows the photo.
- The web hero offers fullscreen for a playing YouTube video from the page's chrome, as it does for an uploaded one, because the mobile layout covers the bottom of the slide where YouTube draws its own controls (#563). On iPhone Safari, which has no fullscreen for elements, that offer is absent and YouTube's own controls remain.
- Swiping away from a playing YouTube slide unloads the player, which stops it. Without YouTube's JavaScript API there is no other way to pause an iframe, and the API is not worth loading for this.
