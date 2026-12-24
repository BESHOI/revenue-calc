# TODO

## Certificate renewal

- Add a Renew action that creates a new certificate from a matured one.
- Link the old and new certificates as a renewal chain.
- Keep the old certificate history and stop its future payouts at maturity.

## Break/Reddem certificate

- add a notification/card to notify the user that he should do that aslo beside the cert row

## Feedback attachments — Cloudflare R2

Move feedback attachments out of Postgres base64 and into a private Cloudflare R2 bucket.

- Store only object metadata in `feedback`: object key, original name, content type, size, checksum.
- Upload through a presigned URL or a server-side upload route.
- Download through short-lived signed URLs, restricted to authorized reviewers.
- Add server-side type/size and magic-byte validation, plus malware scanning.
- Add retention and deletion rules, including deletion when the account is deleted.
- Add the R2 bucket env vars and CORS configuration.
