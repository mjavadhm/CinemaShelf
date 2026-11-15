# Controls and dialog polish plan

## Problem and scope
Native select popups retain browser/OS styling and cannot reliably match the application's spacing and rounded borders. The Letterboxd login card places a long action beside its heading, creating cramped spacing. Replace native selects with one accessible styled component and rebuild the import dialog layout. Keep all synchronization, rating, filtering, and sorting contracts unchanged.

## Implementation
- Shared Radix Select wrapper: matching trigger/menu styling, check indicator, keyboard/typeahead behavior, collision-aware portal placement, scrolling, and focus restoration.
- Collection filters: four equal columns, separate connected-drive toggle, consistent 44px controls and 36px sorting controls, fixed-width page-size control.
- Letterboxd: Radix Dialog, independently scrollable content and fixed header/footer, full-width login card with a separate action row, labeled fields, shared selects, responsive grids, keyboard tabs, and focus return to the opener.
- Shared CSS: consistent border weights, radii, focus rings, spacing, and disabled/selected states.

## Verification
Build with TypeScript/Vite; inspect open menus and dialog at desktop/mobile sizes. Exercise pointer selection, keyboard selection, Escape, focus return, menu placement inside a scrollable modal, tabs, and reset without launching a browser sync or modifying personal data. No migrations or backend changes.
