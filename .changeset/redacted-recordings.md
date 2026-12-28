---
'@ottoai/zuno-testing': patch
---

Redact all secret and token headers in HTTP recordings, including `PLAID-SECRET`. Delete and create
again each recording that contains a Plaid request.
