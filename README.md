# rex-local-search

Current release: `v0.1.0`. Versions follow rex-core's rule: [RELEASING.md](https://github.com/bric-digital/rex-core/blob/main/RELEASING.md).

## Selectors

Each site finds the local pack, the results and the other parts of the page it reads with CSS selectors it carries as defaults. A site's `selectors` replaces any of them, so a change in the search engine's markup is fixed in configuration rather than in a new extension release.

```json
"sites": {
  "google": {
    "selectors": {
      "pack": "div[aria-label*=\" Location results for \"]",
      "pack_rows": "[data-record-click-time]",
      "results": "[data-rpos]",
      "location_line": "[data-hveid]:has(update-location):not(:has([data-hveid] update-location)):not([role=\"contentinfo\"], [role=\"contentinfo\"] *)",
      "navigation": "div[role=\"navigation\"]",
      "filter_chips": "[role=\"listitem\"] > a[aria-label^=\"Add \"], [role=\"listitem\"] > a[aria-label^=\"Remove \"]",
      "ad_markers": "[data-is-ad], [data-text-ad], [data-travel-ad], [role=\"region\"][aria-label=\"Ads\"], a[href*=\"/aclk?\"]",
      "panel_name": "[data-attrid=\"title\"]",
      "place_id": "[data-fid^=\"0x\"]",
      "place_id_attribute": "data-fid",
      "result_to_copy": ".rex-local-search-result:has(h3):has([data-sncf=\"1\"])",
      "copy_title": "h3",
      "copy_snippet": "[data-sncf=\"1\"]",
      "copy_other_snippet_rows": "[data-sncf]:not([data-sncf=\"1\"])",
      "copy_breadcrumb": "cite",
      "copy_thumbnails": "img[data-csiid]",
      "copy_buttons": "svg"
    },
    "removed_link_attributes": ["ping", "data-ved", "jsname", "jsaction"],
    "icon_max_width": 48,
    "web_results": {
      "hosts": ["www.google.com", "google.com"],
      "path": "/search",
      "excluded_parameters": ["tbm"],
      "filter_parameter": "udm",
      "filter_values": ["14"]
    }
  }
}
```

The values shown are Google's defaults. `pack` finds the local pack, `pack_rows` the places inside it, and `results` the result blocks; every `results` match that is not the local pack counts as a result. When `pack` finds nothing, the `results` match that contains a "Local Results" heading is taken as the local pack. `location_line` finds the line that shows the searcher's location above the pack, and not the one in the page footer. The text before the colon in the label of the element `pack` finds, such as "Places", is the pack's kind.

`navigation` finds the search engine's navigation bar; its parent gets the class `rex-local-search-navigation`. `filter_chips` finds a filter chip above the local pack; the list that holds it gets the class `rex-local-search-filters`. Manipulations can hide either one. `ad_markers` decides whether a treated element holds an ad (see Page elements). When a business panel has no Places link, the treated result links to Google Maps using the panel's name, which `panel_name` finds, and its place ID, which is the `place_id_attribute` value of the element `place_id` finds. Changing `ad_markers`, `panel_name` or `place_id` does not change the built-in `fields` and `parts` of the business panel kinds, which use the same defaults; to follow a change there, override `fields` or `parts` in the action (see Page elements).

### The copied result

Every treated result, for the local pack and for each `page_elements` kind, is a copy of one real result on the page, with its parts rewritten. `result_to_copy` finds that result; the first match is copied, together with its parent. When it finds nothing, no element on the page is treated and the record has `applied: not_collapsed`. The other selectors find the parts inside the copy:

- `copy_title`: the title, replaced with the treated result's title.
- `copy_snippet`: the snippet, replaced with the treated result's snippet lines.
- `copy_other_snippet_rows`: other rows of the snippet, such as a rating or a date. Each is removed unless it holds the `copy_snippet` element.
- `copy_breadcrumb`: the address line, replaced with `https://www.google.com` and the breadcrumb. By default the site name is found from it too: the element before the block that holds the address line.
- `copy_site_name`: no default. When set, every match's text is replaced with the site name, and the site name is not looked for beside the address line.
- `copy_thumbnails`: page images in the copy. They are hidden, or, when the copy has a site name block (`.notranslate`), given a grey background until the icon or image replaces them.
- `copy_buttons`: buttons and menus in the copy, which are hidden.

`result_to_copy` and the part selectors are separate values. A change to the title or snippet markup usually needs both `result_to_copy` and `copy_title` or `copy_snippet` changed.

Two settings beside `selectors` are not selectors. `removed_link_attributes` lists the attributes taken off every link in the copy, so a click goes to the treated result's link and not to the result that was copied. `icon_max_width` is a width in pixels: an image in the copied result narrower than this is its site icon, and any other is its preview image. A value of the wrong type is ignored and the default is used.

### Web results pages

`web_results` says which pages the module acts on. A page is a web results page when its host is one of `hosts`, compared case-insensitively, its path is `path`, it has a `q` parameter, it has none of the `excluded_parameters`, and its `filter_parameter` is absent or one of `filter_values`. Each of the five values has the Google default shown above and is replaced on its own; a value of the wrong type is ignored and the default is used. The name of the query parameter, `q`, is not configurable.

### The pack's container

The element `pack` finds is inside the block that the module treats as the local pack: the block that is tagged `rex-local-search-widget`, read for its rows and map, and replaced. By default that block is the second element with a `data-hveid` attribute, counting upward from the `pack` match and including it. `pack_container` has no default. When it is set, the block is the nearest element that matches it, counting upward from the `pack` match and including it. When nothing matches, or the match is the page's `html` or `body`, the pack is not tagged and stays as it is.

```json
"selectors": {
  "pack_container": "div[data-local-block]"
}
```

The value above is only an example of the form; choose one from the page's markup at the time.

Every `selectors` value but `place_id_attribute` is checked before the page is touched. When one is not a valid CSS selector, the module logs its name as an error and uses the site's default for it, so the page is still treated. The record lists the names in `invalid_selectors`.

Collapsing takes the local pack out of the page, then removes each container of the pack that is left showing nothing but the location line. A container that still shows anything else, such as ads, stays as it is. Any `<style>` element inside what is removed stays at the same place in the page, because Google keeps rules there that other parts of the page use.

## Page elements

Besides the local pack, the module treats elements that `page_elements` rules name. Each rule has a `base_url` and a list of `actions`; a rule applies on pages whose address contains `base_url`, compared case-insensitively.

```json
"local_search": {
  "wait_ms": 1000,
  "page_elements": [
    {
      "base_url": "https://www.google.com/search",
      "actions": [
        { "action": "collapse_local_serp", "kind": "business_panel", "selector": ".rex-serp-business-panel" }
      ]
    }
  ]
}
```

`collapse_local_serp` is the one action. It replaces each element its `selector` finds with one treated result, built from the page's first result so it looks like the results around it. `selectors`, keyed by site identifier such as `google`, takes the place of `selector` on that site. `kind` labels the element; the treated result carries it as `data-rex-local-search-kind`, and the record lists it in `kinds`. An element is treated whether or not it holds an ad. When the element or one of its parts holds an ad marker (by default `data-is-ad`, `data-text-ad`, `data-travel-ad`, the "Ads" region or an ad-click link, `/aclk?`), the treated result carries `data-rex-local-search-contains-ads="true"`, so a page record such as rex-page-events-search's `contains_ads` can still see the ad. A local pack's treated result is marked the same way.

The other parameters, with their defaults when the kind supplies none:

- `placement`: `in_place` puts the treated result where the element was; `top_of_results` puts it first in the results column. Default `in_place`.
- `title`, `snippet` (a list of lines) and `breadcrumb`: template strings with tokens such as `{{query}}`, `{{placelist:N}}` and `{{<field>}}`. Default empty. A snippet line that renders empty is left out, with no blank line. A title that renders empty is replaced by the kind's default title, rendered with the same values; if that is empty too, the treated result keeps the title of the result it copies.
- `fields`: CSS selectors keyed by token name; `{{<name>}}` is the text of the first match. `items`: the rows `{{placelist:N}}` lists. Default none.
- `{{placelist:N}}` names each place by the text of its heading. A sponsored place keeps its place in the list. Its name comes from its own heading, not the heading of the ad menu Google puts inside or just before it, and leaves out the menu's text.
- `link`: a CSS selector for the link whose `href` the treated result uses. Default none.
- `image` (`first`, an image URL or `extension:<name>`) and `icon` (an image URL or `extension:<name>`). Default none.
- `parts`: CSS selectors for other pieces of the same element, looked up after the element and removed with it. Default none.

On Google, the `business_panel`, `business_panel_narrow` and `hotels` kinds supply every parameter but `selector`, as the next two sections list, and an action's own values replace them. The local pack is found by the site's `pack` selector and treated by the site's `manipulations`, so it needs no action; its kind is the pack's label in lowercase, such as `places`, `businesses` or `locations`, or `local_pack` when the pack has no label.

`wait_ms`, default 1000, is the longest time the actions watch the page for their elements, in milliseconds from when the page is parsed or the configuration reaches it, whichever is later. An action stops waiting once its selector finds something, once the wait ends, or, once rex-page-manipulation has marked the page with `rex-page-manipulation-done`, once the page has gone 300 ms without a change. rex-page-manipulation tags elements Google adds later within 250 ms of each change, so an element added while the page is still changing is found; one added after its action stops waiting stays as it is, even within `wait_ms`. Without that marker, on a results page without the elements, the module waits the whole `wait_ms` before it adds the done marker and sends the record, so a page kept hidden until the done marker stays hidden that much longer. With variant assignment on, the module records what the page held before changing it, so it finds every element first: the local pack and the elements are treated only once each action has found its elements or `wait_ms` has ended.

## Single-business panels

rex-page-manipulation tags the panels with `add_class` rules, and rex-local-search replaces each tagged panel with one treated result. rex-page-manipulation has no defaults of its own, so the configuration carries these rules:

```json
"page_manipulation": {
  "enabled": true,
  "page_elements": [
    {
      "base_url": "https://www.google.com/search",
      "actions": [
        { "action": "add_class", "selector": "[role=\"main\"] > div:has([data-attrid=\"title\"]):is(:has([data-fid^=\"0x\"]), :has(+ div a[href^=\"/maps/place/\"]))", "class_name": "rex-serp-business-panel" },
        { "action": "add_class", "selector": "#rhs [data-rpos]:has([data-attrid=\"title\"]):has(a[href^=\"/maps/place/\"])", "class_name": "rex-serp-business-panel-narrow" }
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

rex-page-manipulation acts only when its `enabled` is `true`, and only if the extension loads its browser part. `local_search` also needs `"enabled": true` and its `sites` entry, as in "Query variants" below.

The first rule tags the header of the full-width panel at the top of the main column; the second tags the first block of the panel in the right column. Each takes only a panel with a sign of a business, so a panel about a person or a film is left as it is. For the narrow panel the sign is a Places link (`/maps/place/`). For the full-width panel it is a place ID (`data-fid`) in the header or a Places link in the block after it: on some pages the only Places link is inside the interactive map, which Google adds after the page loads and sometimes much later. A panel is treated whether or not it holds an ad. On Google, the `business_panel` and `business_panel_narrow` kinds supply every other action parameter, and an action's own values replace them:

- `title`: `{{name}} - {{subtitle}}`, where the subtitle is the category and location. In the full-width panel it is the first plain text after a separator dot, so a price before it is skipped.
- `snippet`: `{{address}}. {{hours}}` on the first line and `{{rating}}` on the second. The rating is the panel's own stars and review count, copied as they are. A missing value drops its separator.
- `breadcrumb`: `Maps`; `link`: the panel's Places link, or a link made from the panel's name and place ID when it has none; `image`: the first image in the panel.
- `placement`: `in_place` for the full-width panel and `top_of_results` for the narrow one, so the narrow panel's result comes first in the main results column.
- `parts`: the other pieces of the same panel. For the full-width panel these are its media block (map and photos) and its right-column blocks; for the narrow panel, its other right-column blocks. Fields, link and image are looked up in the tagged element first, then in each part. The parts are removed with the panel when the treated result is written. A right-column part never holds an ad, so a sponsored tile in the right column stays, even when it shares a container with the panel.

## Hotels pack

The main hotels pack, with the "Hotels" heading, dates, prices and booking, is tagged and treated the same way:

```json
{ "action": "add_class", "selector": "[role=\"main\"] > div:has([role=\"heading\"]):has(a[data-lat][href^=\"/travel/search\"]):not(:has(#rso)):not(:has([role=\"heading\"]:containsInsensitive(\"Sponsored\")))", "class_name": "rex-serp-hotel-pack" }
```

```json
{ "action": "add_class", "selector": "[role=\"main\"]:not(:has(> div:has([role=\"heading\"]):has(a[data-lat][href^=\"/travel/search\"]):not(:has(#rso)):not(:has([role=\"heading\"]:containsInsensitive(\"Sponsored\"))))) #rso [data-rpos]:has([role=\"heading\"]):has(a[data-lat][data-index]):has(a[href^=\"/travel/search\"]:not([data-lat]))", "class_name": "rex-serp-hotel-pack" }
```

```json
{ "action": "collapse_local_serp", "kind": "hotels", "selector": ".rex-serp-hotel-pack" }
```

The first selector finds the block above the results column that holds a heading and hotel rows. On some pages the main pack sits inside the results column instead; the second selector finds it there, by its hotel rows and its "See more" link to the hotels search, only when no main pack sits above the results column. Neither matches the "More hotels" block or the AI Overview, which are inside the results column, or the "Sponsored Hotels" carousel, found by its heading with rex-core's `:containsInsensitive`. The main pack is treated whether or not it holds an ad. The `hotels` kind supplies:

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

Each variant has an `id`, a `weight` and its own `manipulations`, which replace the site's `manipulations` on pages assigned that variant. Weights are any positive numbers; a variant's share is its weight divided by the total. An invalid `variants` list is logged as an error, the site `manipulations` apply, and the record has `untreated_reason: invalid_variants`.

A variant is chosen from a hash of the participant identifier and the normalized query (lowercase, trimmed, whitespace collapsed), so the same participant gets the same variant for the same query on every visit, and different participants are assigned independently.

`reorder.target_websites` lists domains. The first treated result in page order, of any kind, swaps places with the first result whose host equals a listed domain or is a subdomain of it, compared case-insensitively. Any other treated result stays where it is.

### Record only

`variant_assignment.record_only` defaults to false. When it is true (with `enabled` also true), the variant is assigned and recorded exactly as above, but the page is left as it is: no `styles`, no `manipulations` and no reorder. This gives a comparison group the same record as the group that sees the variants, as long as both use the same `variants` ids and weights. An invalid `variants` list is logged as an error, the page is left as it is, and the record has `untreated_reason: invalid_variants`.

The comparison group's configuration also carries the same rex-page-manipulation `add_class` rules, the same `local_search.page_elements` and the same site `selectors` as the group that sees the variants, so `pack_found` and `kinds` mean the same thing in every group. The `add_class` rules only add class names, which the page does not show. Without them, a page whose only element is a panel or a hotels pack records `pack_found: false` in the comparison group and `true` in the other, and nothing is logged.

### Record

The module acts only on web results pages: on Google, by default, `/search` with a `q` parameter, no `tbm` parameter, and no `udm` parameter other than `14` (the Web filter). The site's `web_results` changes this (see "Web results pages"). Other pages, such as places pages and the robot check page, are left unchanged apart from the done marker and produce no record.

Each results page produces one `local-search-variant` record, with the participant identifier as `source`, and one more each time the person returns to the page through the back and forward cache. A page the module could not treat produces the same record with `untreated_reason`. The payload holds:

- `url`: the results page address.
- `page_view_id`: the results page view the record belongs to, as rex-page-events-search publishes it (see "Page view" below), or null when no page view was published within 2 seconds.
- `reason`: `page_load` for the record made when the page loaded, `page_view_start` for a record made when the page was restored from the back and forward cache. A restored page keeps the variant, kinds and applied value it had, so those fields repeat the first record's.
- `untreated_reason`: present only on a page the module left untreated. `invalid_variants`: `variant_assignment.variants` is not valid (the site `manipulations` apply unless `record_only` is true). `error`: the module stopped with an error. Such a record has `url`, `page_view_id`, `reason` and the reveal fields (`ready_ms`, `revealed_ms`, `revealed_by`, `timed_out`), and no `pack_found`, `kinds`, `variant` or `applied`.
- `page_changed`: present only with `untreated_reason`. True when the module had started changing the page before it stopped, such as the site `manipulations` on a page with invalid `variants`, or a change interrupted by an error; false when it had not.
- `invalid_selectors`: the names of the site `selectors` values that are not valid CSS selectors, such as `["filter_chips"]`, in alphabetical order. The site's defaults were used for them. Present only when there is at least one, on treated and untreated records alike.
- `pack_found`: whether the page had a local pack or an element a `page_elements` action found, whether or not it was then treated. Record-only and treated pages are judged the same way.
- `kinds`: the kind of each local pack and found element, in page order as the page was before any treatment, such as `["business_panel", "places"]`. A treated result placed `top_of_results` is still listed where its element was. Present only when `pack_found` is true.
- `variant`: the id of the assigned variant. Absent when `pack_found` is false, or when no variant was assigned.
- `applied`: present only when `pack_found` is true.
  - `collapse`: the card was collapsed and nothing was reordered. This is also the value when there is no participant identifier, or the assigned variant has no `reorder`.
  - `collapse_and_reorder`: the card was collapsed and swapped with a target website result.
  - `collapse_fallback`: the variant asks for a reorder, but no result matched a target website, so the card was only collapsed.
  - `not_collapsed`: the module tried to collapse at least one element and wrote no treated result, for example because the page had no result to copy. The elements stay as they were, and nothing is reordered.
  - `none`: `record_only` is true, so the page was not changed.

Without a participant identifier no variant is assigned, a warning is logged, the site `manipulations` apply, and the record has `source` set to an empty string.

### Reveal record

Each results page load also produces one `local-search-reveal` record when the page is shown to the person, whatever showed it. It is sent on every page where `local_search.enabled` is true and the site's web results check passes, with or without `variant_assignment`. The module does not show the page itself: it waits for the marks the reveal leaves on the `<html>` element (class `rex-page-revealed`, attributes `data-rex-revealed-ms` and `data-rex-revealed-by`), which rex-page-manipulation writes. The record has the participant identifier as `source`, and its payload holds:

- `url`: the results page address.
- `page_view_id`: as on the variant record (see "Page view" below).
- `revealed_ms`: milliseconds from the start of the page's response to the reveal.
- `revealed_by`: what showed the page, as the reveal marked it, such as `match`, `deadline`, `fallback`, `no_rule` or `error`.

The record's date is the time of the reveal on the computer's clock, also when the page was shown before the module's configuration arrived. A page restored from the back and forward cache produces no second reveal record, because a restored page is shown at once. A page that is never marked as shown produces none.

On a variant record, `revealed_ms` and `revealed_by` are filled only when the page was shown before `ready_ms`. The reveal record gives the time for every page.

### Page view

`page_view_id` lets a variant record be joined to rex-page-events-search's records from the same results page, without either module importing the other. rex-page-events-search puts the current page view's id on the `<html>` element as `data-rex-search-page-view-id` and dispatches a `rex-search-page-view` event on `document` when a page view starts. When the record is ready, the module reads the attribute; if it is not there yet, it waits for the event, for up to 2 seconds from when the page is shown. A page prerendered by the browser is shown when the person opens it, so a prerendered page that is never opened produces no record. A search that changes the query without reloading the page starts a new page view in rex-page-events-search but no new variant record, because the variant belongs to the query the page loaded with.

## Done marker

When the module has finished with a page, it adds the class `rex-local-search-done` to the `html` element. That happens on every page the browser part runs on, whatever the outcome: after the collapse and any reorder, after detection on a record-only page, when a page has no pack and its `page_elements` actions have waited out `wait_ms`, as soon as a page is not a web results page, when the module is disabled or has no configuration, and after an error. On pages with a record, the class is added before the record is sent.

A page can be kept hidden until then with rex-page-manipulation's `obscure_page`, using `"wait_for": "html.rex-local-search-done"`, and its `delay` as the longest wait.
