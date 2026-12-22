# Saved Google results pages

The `.html` pages here are Google results pages saved on 2026-12-06 from a person's own signed-out Chrome session (dark theme, US location), one per query in the file name. `tests/specs/deck-pages.spec.js` loads each page through the helpers in `tests/specs/deck-helpers.js`.

Each page was scrubbed before it was saved here:

- Scripts, styles, comments and iframes are removed, along with script attributes such as `jsaction` and `on*`.
- Every `data-attrid` value is kept, and so is the hotels pack header with its city and state (for example "Hotels | New York, NY").
- Every word of three or more letters in text, and in attribute values other than structural ones (`class`, `id`, `data-attrid`, `role`, `data-ved`, `data-hveid`, `data-rpos`, the ad markers and similar), is replaced with a made-up word. Digits, punctuation, short words such as "mi", and the labels detection reads ("Places", "Businesses", "Locations", "Location results for", "Sponsored", "People also ask", "AI Overview", "Top sights" and others) are kept.
- URLs keep their host, parameter names and the values of `udm` and `tbm`; other path segments and values are scrambled.
- Each image source is replaced with a one-pixel placeholder that ends in `#image-<n>`.

| Page | What it shows |
|---|---|
| `coffee-near-me.html` | Local pack labelled "Places" |
| `plumbers-near-me.html` | Local pack labelled "Businesses" |
| `starbucks-near-me.html` | Local pack labelled "Locations" |
| `seaworld-san-diego.html` | Full-width single-business panel at the top, and a right-column panel |
| `salernos-pizza-oak-park.html` | Full-width panel of a restaurant, with the price before the category. Keeps Google's real text. |
| `joes-pizza-nyc-times-square.html` | Narrow single-business panel in the right column |
| `hotels-in-new-york.html` | Hotels pack with dates, prices and map, and a second "More hotels" pack |
| `things-to-do-in-nyc.html` | "Top sights" and "Top experiences" panels |
| `boston-to-cambridge-directions.html` | Directions panel |
| `plumber-near-me.html` | Standalone sponsored local services tile above a "Businesses" pack |
| `restaurants-near-me.html` | "Places" pack and a standalone AI Overview |
| `plumbers-naperville.html` | "Businesses" pack with a sponsored row inside it |
| `personal-injury-attorney-chicago.html` | "Businesses" pack with a sponsored row inside it |
| `hotels-near-madison-square-garden.html` | Hotels pack inside the results column, below sponsored results, with no pack above it |

The AI Overview that follows "People also ask" is on `joes-pizza-nyc-times-square.html`.

`variants/` holds copies changed for one test each:

- `joes-pizza-nyc-times-square-ad-beside-panel.html`: the sponsored tile from the right column of `seaworld-san-diego.html` added to the right column, beside the panel's container.
- `joes-pizza-nyc-times-square-ad-inside-panel.html`: the same tile added inside the panel's container, before its first block, as Google placed it on `seaworld-san-diego.html`.
- `joes-pizza-nyc-times-square-with-pack.html`: the "Places" pack block from `coffee-near-me.html` (the `data-hveid="CAwQBg"` block) added in the results column, before the result with `data-rpos="5"`, so the page holds a narrow panel and a pack.
- `seaworld-san-diego-no-hours.html`: the hours block removed from the right column.
- `seaworld-san-diego-no-address-no-hours.html`: `seaworld-san-diego-no-hours.html` with the address block (`data-md="1002"`) removed too.
- `hotels-in-new-york-sponsored-block.html`: a copy of the "More hotels" block added above the main hotels pack, with its heading changed to "Sponsored Hotels" and its first `/travel/search` link pointed at `/aclk`. The saved page has no sponsored hotels carousel, so this stands in for one.
- `hotels-in-new-york-sponsored-block-absolute-link.html`: `hotels-in-new-york-sponsored-block.html` with the `/aclk` link written as an absolute `https://www.google.com/aclk` link.
- `hotels-in-new-york-sponsored-block-travel-ad-marker.html`: `hotels-in-new-york-sponsored-block.html` with the `/aclk` link pointed back at `/travel/search` and `data-travel-ad="1"` added to the block's first `div`, so the block is marked only by the attribute.
- `joes-pizza-nyc-times-square-ad-absolute-link.html`: `joes-pizza-nyc-times-square-ad-beside-panel.html` with the tile's `/aclk` link written as an absolute `https://www.google.com/aclk` link.
- `joes-pizza-nyc-times-square-ad-text-ad-marker.html`: `joes-pizza-nyc-times-square-ad-beside-panel.html` with the tile's `/aclk` link pointed at `/search` and `data-text-ad="1"` added to the tile's first content `div`, so the tile is marked only by the attribute.
- `joes-pizza-nyc-times-square-no-business-signs.html` and `seaworld-san-diego-no-business-signs.html`: the saved pages with every `/maps/place/` link pointed at `/search`, and the `data-local-attribute` and `data-md` address and hours markers removed. The SeaWorld copy has its place IDs (`data-fid`) removed too. They stand in for a knowledge panel about something other than a business, which has a title but no Places link, address or hours.

`target/` holds copies for the swap tests. In each, the result with `data-rpos="10"` has every link and the start of each `cite` pointed at `https://WWW.Example-Reviews.com/biz/1`, an example domain written in mixed case:

- `coffee-near-me.html`, `seaworld-san-diego.html`, `joes-pizza-nyc-times-square.html` and `hotels-in-new-york.html`: copies of the pages of the same name.
- `seaworld-san-diego-with-pack.html`: `target/seaworld-san-diego.html` with the "Places" pack block from `coffee-near-me.html` (the `data-hveid="CAwQBg"` block) added in the results column, before the result with `data-rpos="4"`.

`late/seaworld-san-diego.html` is `seaworld-san-diego.html` with a script added that takes out the first result block and puts it back 500 ms after the page loads.

The location line in each page is at ZIP code and city level (the words are made up, the ZIP code and state are kept). A page with a sponsored row inside a pack is still to come.
- `hotels-in-new-york-zip-code-heading.html`: the hotels pack heading changed to "Hotels | 60304, Oak Park, IL", as Google printed it for a "hotels near me" search.
- `hotels-in-new-york-two-word-label.html`: the hotels pack heading changed to "Best Hotels | New York, NY", as Google prints it for a "best hotels in" search.

## Checking against a current page

The pages above have no `<style>` elements, so they cannot show whether treating a page breaks Google's layout. `google-page-styles.spec.js` tests that on a small hand-built page, and also on a current hotels page when one is saved here. Without it, that test is skipped. To run it:

1. In a signed-out Chrome window without the extension, search Google for `hotels in new york`. The page needs the hotels pack at the top and a "More hotels" block in the results.
2. In DevTools, right-click the `<html>` element, choose Copy > Copy outerHTML, and save it as `tests/data/current/hotels-in-new-york.html`. Git ignores this folder.
3. Run `npm test -- google-page-styles`.
