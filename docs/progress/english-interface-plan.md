# English interface and collection refresh

## Scope
Translate the complete frontend into English and use left-to-right layout and English number/date formatting. Refresh the application shell, collection cards, and filter toolbar. Default and reset sorting use personal rating descending, with unrated titles last through the existing server sort contract.

## Components and data flow
- Application shell: responsive navigation, collection search, storage availability, and existing management dialogs.
- Collection: labeled filters, removable active-filter chips, visible sort controls, result counts, and responsive poster grid.
- Existing dialogs and other pages: English labels, feedback, placeholders, and accessible controls. Original catalog data is preserved; English title/genre fields take display priority.
- `LibraryPage` → `useLibraryItems` → `/api/library/items?sort_by=user_rating&sort_order=desc`. No backend schema changes.
- Keep existing page-scoped resolution/connected-drive filtering explicit; no silent expansion of backend filter contracts.

## Validation
Production TypeScript/Vite build; translation audit; browser checks at desktop and mobile widths; read-only API check for rating order. Exercise filters, reset, navigation, and dialogs without starting scans, scraping, playback, or downloads. Document results in the walkthrough.
