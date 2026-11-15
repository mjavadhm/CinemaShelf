# Controls and dialog polish walkthrough

## Delivered changes
The collection and Letterboxd settings no longer use OS-native select popups. `SelectField` wraps Radix Select with one trigger/menu style: subtle 1px borders, consistent radii, a selected-item checkmark, highlighted options, and a portaled menu that stays within the viewport. All eight select controls were replaced. Sorting defaults and existing event handlers remain unchanged.

The collection now uses four equal filter columns on desktop. Connected-drive availability sits with the secondary controls, allowing full filter values and preventing the availability label from wrapping. The page-size trigger has a fixed width and its label stays on one line.

Letterboxd uses Radix Dialog with a fixed header/footer and a scrollable body. The login card stacks its heading, explanation, and action with explicit gaps instead of squeezing the button beside the title. Inputs and selects share heights and radii. Import preferences, checkboxes, upload selection, tabs, result states, and action buttons use a consistent spacing scale. At phone width the field grids stack; long content scrolls while actions remain available.

Keyboard tab switching, Escape dismissal, focus containment, and focus return to the opening button were verified. No synchronization or scraping is started by opening the dialog or switching tabs. The existing import hooks and API contracts are unchanged.

## Validation
- TypeScript/Vite production build passed. Vite reports an advisory that the main bundle exceeds 500 kB after adding the UI primitives; this is not a build failure.
- Real browser at 1280×720 and 390×844: open dropdown styling, keyboard selection of 1080p, matching filter chip/results, reset, nested select placement in a scrolled dialog, Escape closing the select while preserving the dialog, keyboard switching between import tabs, and dialog dismissal returning focus to its opener.
- Inspected both actual open menus and the Letterboxd login card, rather than only closed controls.
- `git diff --check` passed. No native `<select>` markup remains in the application source; Radix may render its hidden form control internally.
- No scans, browser login launch, syncs, downloads, or personal-data changes were performed during verification. No database migration or backend changes were necessary.

## References and previews
- Radix Select: https://www.radix-ui.com/primitives/docs/components/select
- Dropdown preview: `/tmp/cinemashelf-controls-dropdown.jpg`
- Letterboxd dialog: `/tmp/cinemashelf-letterboxd-dialog.jpg`
- Mobile dialog: `/tmp/cinemashelf-letterboxd-mobile.jpg`
