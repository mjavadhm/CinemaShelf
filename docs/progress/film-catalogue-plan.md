# Film catalogue redesign

The main task is finding a film by its artwork, personal rating or drive availability. Put one real highly rated title on a wide programme cover and use the same local catalogue to fill the shelves below it.

## Visual system

| Role | Colour |
| --- | --- |
| Auditorium | #191923 |
| Drawer | #242432 |
| Divider | #434353 |
| Programme stock | #d2c3f1 |
| Captions | #b5b4c3 |
| Type | #f5f2fa |

Archivo Narrow bold sets the programme title, film titles and wordmark. DM Sans sets controls and metadata. Left-align artwork captions and controls. Keep the posters free of badges. Use the lilac stock for the printed programme, primary action and personal score.

## Layout study

    A   navigation column | heading / four filters / status / results / posters

    B   brand / destinations                    search / add / tools
        film, rating and year                   widescreen still
        Filters             Film library                 sort
        fields              poster   poster   poster   poster

A still gives the tools the best part of the screen. Choose B. The programme only appears on the default first page with rated films. Searches and filtered views lead directly to results. On narrow screens the filters open in place and the shelf fits two posters.

## Verification

Build the frontend and exercise the real local UI, including sorting, filter/reset, work details, watchlist, import dialog and narrow layouts. Use read-only catalogue interactions.
