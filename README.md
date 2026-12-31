# Magic card archive

Private card collection, deck builder and play table.

- `public/` the page, its drawn card art and the card data (`names`, `sets`, `lists`, `copies`)
- `public/shim.js` connects the page to storage and turns on card images from Scryfall
- `api/state.mjs` saves decks, stars and edits in a private Vercel Blob store
- `api/photo.mjs` stores your own card photos there
- `api/prices.mjs` fetches euro prices from Scryfall, once a day, and keeps their history
- `api/search.mjs`, `api/printings.mjs` look up cards and printings at Scryfall (`lib/scryfall.mjs`)
- `seed.json` the decks the site starts with

The Vercel project must have a connected private Blob store and Vercel Authentication switched on for all deployments.
Card images are © Wizards of the Coast and come from Scryfall. Unofficial Fan Content.
- `public/reader.js` reads a card from a photo on the device, with Tesseract.js (Apache 2.0) from `public/read/`, and compares it with the scans to find the printing
- `lib/german.mjs`: list of German card names with the English ones, read from Scryfall and kept in the store as `names-de.json`. The daily price run renews it every two weeks; `/api/names?lang=de&build=1` reads on by hand (repeat until `complete`)
- `public/draft.js` makes balanced booster packs from the collection, and picks and builds decks for computer players
- `public/game.js`: rules engine and computer opponent for the play table (reads card texts, attacks, blocks, casts; what it does not know is left to the person)
- The board against the computer is the last part of the play code in `index.html` (`board`, `chip`, `duelDraw`, `fit`); the computer moves one step at a time in `tick`
- `public/cup.js`: background worker for the deck tournament, where the computer plays all decks against each other. Raise the `'1:'` in `cupDecks` when game.js changes a lot, so old results are dropped
