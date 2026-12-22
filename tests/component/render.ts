// Renders .astro components to HTML with Astro's container API, React islands included, and parses the result.
// Component tests mock src/lib/content.ts (vi.mock) to feed synthetic data to one component; nothing here is built
// into the site.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { loadRenderers } from "astro:container";
import { getContainerRenderer } from "@astrojs/react/container-renderer";
import { parseHTML } from "linkedom";
import { SITE } from "../../astro.config.mjs";

let container: AstroContainer | undefined;

export async function render(component: any, props: Record<string, unknown> = {}): Promise<string> {
  container ??= await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
    astroConfig: { site: SITE },
  });
  return container.renderToString(component, { props });
}

export async function renderDoc(component: any, props: Record<string, unknown> = {}): Promise<Document> {
  const html = await render(component, props);
  return parseHTML(html.startsWith("<!DOCTYPE") || html.startsWith("<!doctype") ? html : `<!doctype html><html><body>${html}</body></html>`)
    .document as unknown as Document;
}
