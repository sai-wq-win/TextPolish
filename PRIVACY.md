# TextPolish privacy notes

Last reviewed: 6 December 2026

TextPolish is designed so document processing happens in the browser on the device you are using. This page explains the technical controls and the small amount of local browser data the app may retain.

## Documents and text

- Files selected in the workspace are read by browser-side code and processed locally.
- TextPolish does not upload selected files or extracted document text to a TextPolish processing server.
- File contents are held in temporary page memory while a tool runs. They are not written to the recent-activity database.
- Exports are created in the browser and downloaded to your device. TextPolish does not overwrite the original input file.

## Network restrictions

The app ships with a Content Security Policy that includes `connect-src 'none'`. This blocks page-initiated fetch, XHR, WebSocket, and EventSource connections. Scripts, styles, workers, fonts, and images are restricted to the app's own origin (with the local blob/data exceptions required for processing and previews).

TextPolish does not include analytics, advertising scripts, third-party CDNs, external fonts, or user accounts. The static website itself is delivered by GitHub Pages; the hosting provider necessarily handles ordinary web requests and may process standard server logs under its own policies. The app's local-processing design does not mean that visiting a hosted website leaves no hosting metadata.

## Data stored by your browser

| Storage | What may be stored | What is not stored |
| --- | --- | --- |
| localStorage | Theme preference, writing goal settings, first-run guide dismissal | Document contents |
| IndexedDB | Up to 10 recent activity entries: tool name, file names, and timestamps | File contents or extracted text |
| Cache Storage | App shell, tool pages, and locally bundled assets for offline use | User documents |

Recent activity can reveal file names, so avoid sensitive names if that matters to you. Use the workspace Settings controls to clear recent activity. You can also clear site data using your browser's site settings; doing so also removes cached app resources and preferences.

## Offline use

After a successful first visit, the service worker can cache the application shell and tool assets. Offline availability depends on the browser allowing service workers and retaining the site's storage. Open the app online once before relying on it offline.

## Important limits

- A browser extension, compromised device, malware, operating-system access, or someone with access to your unlocked device may still access information on your device.
- TextPolish cannot control the hosting provider's normal request logs or your browser's own telemetry.
- Do not treat automated redaction as guaranteed anonymisation. Inspect output before sharing.
- If you choose to send a bug report, include only synthetic examples. Do not send confidential research, student, employment, or personal documents.

## Verify the privacy design

You can inspect the implementation yourself:

1. Open the workspace in a current browser.
2. Open Developer Tools and select the Network panel.
3. Clear the network log, then add a local test document and run a tool.
4. Confirm that document processing does not trigger requests carrying your document or its text.
5. Inspect the document's Content Security Policy and verify the `connect-src 'none'` directive.

The source is available in this public repository. The policy is a technical design claim that can be independently inspected; it is not a claim that the hosting provider never receives ordinary website request metadata.
