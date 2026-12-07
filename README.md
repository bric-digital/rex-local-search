# rex-local-search

Current release: `v0.1.0`. Versions follow rex-core's rule: [RELEASING.md](https://github.com/bric-digital/rex-core/blob/main/RELEASING.md).

## Selectors

Each site finds the local pack and the results with CSS selectors it carries as defaults. A site's `selectors` replaces any of them, so a change in the search engine's markup is fixed in configuration rather than in a new extension release.

```json
"sites": {
  "google": {
    "selectors": {
      "pack": "div[aria-label*=\" Location results for \"]",
      "pack_rows": "[data-record-click-time]",
      "results": "[data-rpos]",
      "location_line": "[data-hveid]:has(update-location):not(:has([data-hveid] update-location)):not([role=\"contentinfo\"], [role=\"contentinfo\"] *)"
    }
  }
}
```

The values shown are Google's defaults. `pack` finds the local pack, `pack_rows` the places inside it, and `results` the result blocks; every `results` match that is not the local pack counts as a result. When `pack` finds nothing, the `results` match that contains a "Local Results" heading is taken as the local pack. `location_line` finds the line that shows the searcher's location above the pack, and not the one in the page footer.

Collapsing takes the local pack out of the page, then removes each container of the pack that is left showing nothing but the location line. A container that still shows anything else, such as ads, stays as it is.

## Single-business panels

rex-page-manipulation tags the panels with `add_class` rules, and rex-local-search replaces each tagged panel with one treated result. rex-page-manipulation has no defaults of its own, so the configuration carries these rules:

```json
"page_manipulation": {
  "page_elements": [
    {
      "base_url": "https://www.google.com/search",
      "actions": [
        { "action": "add_class", "selector": "[role=\"main\"] > div:has([data-attrid=\"title\"])", "class_name": "rex-serp-business-panel" },
        { "action": "add_class", "selector": "#rhs [data-rpos]:has([data-attrid=\"title\"])", "class_name": "rex-serp-business-panel-narrow" }
      ]
    }
  ]
},
"local_search": {
  "page_elements": [
    {
      "base_url": "https://www.google.com/search",
      "actions": [
        { "action": "collapse_local_serp", "kind": "business_panel", "selector": ".rex-serp-business-panel" },
        { "action": "collapse_local_serp", "kind": "business_panel_narrow", "selector": ".rex-serp-business-panel-narrow" }
      ]
    }
  ]
}
```

The first rule tags the header of the full-width panel at the top of the main column; the second tags the first block of the panel in the right column. On Google, the `business_panel` and `business_panel_narrow` kinds supply every other action parameter, and an action's own values replace them:

- `title`: `{{name}} - {{subtitle}}`, where the subtitle is the category and location.
- `snippet`: `{{address}}. {{hours}}` on the first line and `{{rating}}` on the second. The rating is the panel's own stars and review count, copied as they are. A missing value drops its separator.
- `breadcrumb`: `Maps`; `link`: the panel's Places link; `image`: the first image in the panel.
- `placement`: `in_place` for the full-width panel and `top_of_results` for the narrow one, so the narrow panel's result comes first in the main results column.
- `parts`: the other pieces of the same panel. For the full-width panel these are its media block (map and photos) and its right-column blocks; for the narrow panel, its other right-column blocks. Fields, link and image are looked up in the tagged element first, then in each part. The parts are removed with the panel when the treated result is written. A part never holds an ad, so a sponsored tile in the right column stays, even when it shares a container with the panel.

## Hotels pack

The main hotels pack, with the "Hotels" heading, dates, prices and booking, is tagged and treated the same way:

```json
{ "action": "add_class", "selector": "[role=\"main\"] > div:has([role=\"heading\"]):has(a[data-lat][href^=\"/travel/search\"]):not(:has(#rso)):not(:has(a[href^=\"/aclk\"]))", "class_name": "rex-serp-hotel-pack" }
```

```json
{ "action": "collapse_local_serp", "kind": "hotels", "selector": ".rex-serp-hotel-pack" }
```

The selector finds the block above the results column that holds a heading and hotel rows. It does not match the "More hotels" block or the AI Overview, which are inside the results column, or a block that holds an ad. The `hotels` kind supplies:

- `title`: `Hotels in {{heading}}`, a generic default for a study to replace. `{{heading}}` is the pack's heading after its first word and the separator that follows, as printed: "Hotels | New York, NY" gives "New York, NY".
- `snippet`: `{{placelist:3}}` over `items`, the hotel rows (`a[data-lat][data-index]`), with the first hotel's name in bold.
- `breadcrumb`: `Hotels`; `link`: the pack's "See more" link; `image`: the first image in the pack, the first hotel's; `placement`: `in_place`.

## Query variants

Variant assignment is off by default. When `variant_assignment.enabled` is not `true` for a site, the site's `manipulations` apply to every results page and nothing is recorded.

```json
"local_search": {
  "enabled": true,
  "sites": {
    "google": {
      "id": "google",
      "manipulations": {
        "rex-local-search-result": { "operation": "collapse" }
      },
      "variant_assignment": {
        "enabled": true,
        "variants": [
          {
            "id": "collapse",
            "weight": 1,
            "manipulations": {
              "rex-local-search-result": { "operation": "collapse" }
            }
          },
          {
            "id": "collapse_and_reorder",
            "weight": 1,
            "manipulations": {
              "rex-local-search-result": { "operation": "collapse" }
            },
            "reorder": {
              "target_websites": ["example-reviews.com", "example-guide.com"]
            }
          }
        ]
      }
    }
  }
}
```

Each variant has an `id`, a `weight` and its own `manipulations`, which replace the site's `manipulations` on pages assigned that variant. Weights are any positive numbers; a variant's share is its weight divided by the total. An invalid `variants` list is logged as an error and the site `manipulations` apply.

A variant is chosen from a hash of the participant identifier and the normalized query (lowercase, trimmed, whitespace collapsed), so the same participant gets the same variant for the same query on every visit, and different participants are assigned independently.

`reorder.target_websites` lists domains. The collapsed card swaps places with the first result whose host equals a listed domain or is a subdomain of it, compared case-insensitively.

### Record only

`variant_assignment.record_only` defaults to false. When it is true (with `enabled` also true), the variant is assigned and recorded exactly as above, but the page is left as it is: no `styles`, no `manipulations` and no reorder. This gives a comparison group the same record as the group that sees the variants, as long as both use the same `variants` ids and weights. An invalid `variants` list is logged as an error and nothing is recorded.

### Record

The module acts only on web results pages: on Google, `/search` with a `q` parameter, no `tbm` parameter, and no `udm` parameter other than `14` (the Web filter). Other pages, such as places pages and the robot check page, are left unchanged apart from the done marker and produce no record.

Each results page produces one `local-search-variant` record, with the participant identifier as `source`. The payload holds:

- `url`: the results page address.
- `pack_found`: whether the page had a local pack.
- `variant`: the id of the assigned variant. Absent when `pack_found` is false, or when no variant was assigned.
- `applied`: present only when `pack_found` is true.
  - `collapse`: the card was collapsed and nothing was reordered. This is also the value when there is no participant identifier, or the assigned variant has no `reorder`.
  - `collapse_and_reorder`: the card was collapsed and swapped with a target website result.
  - `collapse_fallback`: the variant asks for a reorder, but no result matched a target website, so the card was only collapsed.
  - `none`: `record_only` is true, so the page was not changed.

Without a participant identifier no variant is assigned, a warning is logged, the site `manipulations` apply, and the record has `source` set to an empty string.

## Done marker

When the module has finished with a page, it adds the class `rex-local-search-done` to the `html` element. That happens on every page the browser part runs on, whatever the outcome: after the collapse and any reorder, after detection on a record-only page, as soon as a page has no pack or is not a web results page, when the module is disabled or has no configuration, and after an error. On pages with a record, the class is added before the record is sent.

A page can be kept hidden until then with rex-page-manipulation's `obscure_page`, using `"wait_for": "html.rex-local-search-done"`, and its `delay` as the longest wait.
