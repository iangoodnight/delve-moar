---
"delvemoar": patch
---

### Security

- API: a request body can be at most 64 KiB. A larger one gets a 413
  with the error code `CONTENT_TOO_LARGE`, on every route, before the
  API parses it or looks up the session. No route uses even half that
  much, so as a security fix the limit takes effect right away,
  without a deprecation window. (#178)
