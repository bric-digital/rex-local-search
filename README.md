# rex-local-search

Current release: `v0.1.0`. Versions follow rex-core's rule: [RELEASING.md](https://github.com/bric-digital/rex-core/blob/main/RELEASING.md).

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
          }
        ]
      }
    }
  }
}
```

Each variant has an `id`, a `weight` and its own `manipulations`, which replace the site's `manipulations` on pages assigned that variant. Weights are any positive numbers; a variant's share is its weight divided by the total. An invalid `variants` list is logged as an error and the site `manipulations` apply.

A variant is chosen from a hash of the participant identifier and the normalized query (lowercase, trimmed, whitespace collapsed), so the same participant gets the same variant for the same query on every visit, and different participants are assigned independently.

### Record only

`variant_assignment.record_only` defaults to false. When it is true (with `enabled` also true), the variant is assigned and recorded exactly as above, but the page is left as it is: no `styles` and no `manipulations`. This gives a comparison group the same record as the group that sees the variants, as long as both use the same `variants` ids and weights. An invalid `variants` list is logged as an error and nothing is recorded.

### Record

Each results page produces one `local-search-variant` record, with the participant identifier as `source`. The payload holds:

- `url`: the results page address.
- `pack_found`: whether the page had a local pack.
- `variant`: the id of the assigned variant. Absent when `pack_found` is false, or when no variant was assigned.
- `applied`: present only when `pack_found` is true.
  - `collapse`: the card was collapsed. This is also the value when there is no participant identifier.
  - `none`: `record_only` is true, so the page was not changed.

Without a participant identifier no variant is assigned, a warning is logged, the site `manipulations` apply, and the record has `source` set to an empty string.
