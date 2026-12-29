# Magic card archive

Private card collection, deck builder and play table.

- `public/` the page, its drawn card art and the card data (`names`, `sets`, `lists`, `copies`)
- `public/shim.js` connects the page to storage and turns on card images from Scryfall
- `api/state.mjs` saves decks, stars and edits in a private Vercel Blob store
- `api/photo.mjs` stores your own card photos there
- `api/prices.mjs` fetches euro prices from Scryfall, at most once a day
- `seed.json` the decks the site starts with

The Vercel project must have a connected private Blob store and Vercel Authentication switched on for all deployments.
Card images are © Wizards of the Coast and come from Scryfall. Unofficial Fan Content.
