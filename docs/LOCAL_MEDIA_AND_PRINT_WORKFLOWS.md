# Local media and print workflow review

**Reviewed source:** `storytold/artcraft`, tag `artcraft-v0.41.1`, commit `07ebde1454d4bc99f0d9add90618fb4d871f6b1d`.

## Brightdesk ownership boundary

Products prepare local document content and print-ready output. Brightdesk-Printing owns operating-system printer discovery, capability reporting and print submission. A successful submission is not evidence that a physical page was printed.

## Upstream source assessment

The selected ArtCraft source paths focus on creative media, editor state, file references and hosted media APIs. The reviewed source selection did not identify a printer discovery or OS print-submission module that could be ported as-is. Its media upload, download and CDN/cache paths must not be mistaken for a printing subsystem.

No ArtCraft print adapter, remote file service, editor export pipeline or vendor printer integration has been copied.

## Rules for local product workflows

- Keep document and preview content on the local device.
- Prepare the print request in the owning product and pass only the validated request to Brightdesk-Printing.
- Use the host operating system's configured queues and supported print APIs.
- Keep discovery, availability, submission-accepted and physically-printed states distinct.
- Require user approval before opening native printer setup or changing printer settings.
- Do not introduce third-party printer discovery services, external rendering APIs or remote upload endpoints.
- Report unsupported file formats and printer capability limits clearly; never silently claim a document was printed.

## Status

This record does not change the existing cross-platform print adapter or platform acceptance plan. Any future printing-related upstream source must be independently inspected for OS API use, dependency licences and privacy behaviour before porting.