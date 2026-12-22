// The content security policy. It is in every page, so it holds on any host, and vercel.json sends the same policy as a
// header with frame-ancestors added (a page cannot set that itself). tests/unit/csp.test.ts keeps the two equal.
// Styles may be inline because the page's own stylesheet is; scripts may not.
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self'",
  "font-src 'self'",
  "connect-src 'self' https://api.github.com https://raw.githubusercontent.com",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");
