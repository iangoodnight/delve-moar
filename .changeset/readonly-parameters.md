---
"delvemoar": patch
---

### Fixed

- API: the OpenAPI document says a validation error's `ctx` holds the
  failed rule's values, such as `{"min_length": 3}`, so a client
  generated from it no longer types `ctx` as an empty object. (#711)
