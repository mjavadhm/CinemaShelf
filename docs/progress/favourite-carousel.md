# Favourite carousel

Use the existing ink (#191923), surface (#242432), caption (#b5b4c3), pale lavender (#d2c3f1) and text (#f5f2fa). Keep Archivo Narrow for film titles and DM Sans for controls. A left-aligned invitation and four upright posters share one link. Below them, five short segments show the position and act as direct slide controls.

    Because you liked        [poster] [poster] [poster] [poster]
    Film title               title    title    title    title
    See similar films
    [previous]   ━ ━ ━ ━ ━   [next]

On narrow screens the invitation sits above the posters. Switch on a tap, arrow key or swipe. Open a dedicated route for the full set of unseen matches with the shared director or genres under each poster. Retain the selected slide when returning. Use local catalogue data throughout.

## Implementation and verification

Home shows up to five high-rated films with distinct previews. A preview contains the first four ranked matches, with three displayed on small screens. The full route at `/works/:id/similar` uses the same ranking and includes all matches. Film details also link to this route for other catalogue films. The `liked` search parameter preserves the selected slide.

The frontend production build passed and nine frontend tests passed, including full-list coverage, empty matches, duplicate previews and the five-slide limit. On the running app, selecting the third segment displayed Arrival, opening the slide showed its 99 matches, and Back to favourites returned to Arrival.
