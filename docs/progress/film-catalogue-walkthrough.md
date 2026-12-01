# Film catalogue redesign walkthrough

The new masthead keeps the library, watchlist, search and add-film action in one row on wide screens. The tools drawer contains the drive list, download status, library management, insights and model settings. An offline drive marks the tools button and its count is available in the accessible name.

The library programme takes up to three rated works from the first page of the default personal-rating sort. Its arrows advance only on request. The active work uses the existing local work-details query to obtain its backdrop. A missing or failed backdrop falls back to the poster, then to the title initials. Library and watchlist posters have a local typeset sleeve for missing artwork. Film artwork still uses its existing source. Both type families ship with the frontend.

The filter rail shares the existing selects and query parameters. On phones it expands in place above the two-column shelf. Changing filters or searching puts results first. Quality and connected-drive filters operate on the current page. Watchlist import and film and person details use the shared navigation and typography.

## Verification

- Built with TypeScript and Vite. Main JavaScript is 521.05 kB minified, 154.44 kB gzip. Vite reports its existing chunk-size advisory.
- Nine frontend API integration and metadata service tests passed against isolated test data.
- Checked the running service with its 330-title library. The default highlighted Perfect Blue at 10/10. Advanced to Submarino and followed the film-details link.
- Selected Animation, checked the active filter, reset it, reversed the sort and restored highest first.
- Opened the Letterboxd dialog from Watchlist. Dismissed it without starting an import.
- At a 390 by 844 viewport, opened and closed the filters and storage drawer, verified keyboard focus returned to the tools button, searched for an absent title, and used Show all films to restore the catalogue.

## Artwork framing

The programme now fits the full still over a blurred copy at wider aspect ratios. Its pager sits with the film details. Narrow screens stack the still above the caption. Film posters use contain sizing in the catalogue, filmography, details and search results. The programme and shelf sleeves have softer corners.

Verified the Arrival still, including the small figure at the bottom, at desktop width and at a 390 by 844 mobile viewport. Confirmed the pager switches films and the production frontend builds.

## Background artwork

The library uses light from the current programme image behind the shelf and on its paper and primary button. Film details use the work's landscape still at 1280px. A dark scrim holds the text contrast. Scrolling the first 360px gradually softens and dims the still. The reduced-motion preference keeps this layer static. Works with only a poster use its colours as a soft background. Views without artwork use the shared ink and violet background.

The decorative layer reuses image URLs for tinting. Cross-origin artwork does not require canvas access. Scroll handling is scoped to the mounted still, with at most one update per animation frame.

Confirmed with Perfect Blue on the running frontend that the image loaded at 1280px, the blur reached 16px after scrolling and returned to zero at the top. Checked the mobile layout and the library after returning from the film. The production build and nine frontend API and metadata tests passed.

## Film-specific colour

The detail route samples a small poster thumbnail and picks a hue using chroma-weighted votes from neighbouring hue bins. Fixed lightness steps turn the hue and its strength into the page background, raised surfaces, borders, captions and action colours. Nearly monochrome artwork produces a neutral theme. The backdrop supplies colour if the film has no poster. Offline revisits can read a previously sampled colour from local storage. A failed first read leaves the neutral colours in place.

Only the film detail route installs the palette, including for its header, footer and open dialogs. On leaving the route it removes the document-level variables. The library keeps its separate programme lighting.

Checked Perfect Blue (225°) and American Beauty (30°) in the running browser. Verified different computed header, card and rating colours, a matching cast section after scrolling and restoration of the library header on return. Run the synthetic palette tests with Node 24 and `node --test frontend/tests/posterColour.test.mjs`.
