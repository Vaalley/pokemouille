import { SITE_ORIGIN } from "../src/lib/site.ts";

// The original workers.dev hostname belongs to this script name, not to our DNS zone.
export default {
  fetch(request: Request) {
    const url = new URL(request.url);
    return Response.redirect(`${SITE_ORIGIN}${url.href.slice(url.origin.length)}`, 308);
  },
} satisfies ExportedHandler;
