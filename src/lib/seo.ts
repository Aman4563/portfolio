import type { Resume } from "./schema.ts";

/** schema.org Person for the site owner, built from the resume. `url` is the canonical site URL. */
export function personJsonLd(resume: Resume, url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: resume.name,
    jobTitle: resume.title,
    worksFor: { "@type": "Organization", name: resume.company.name },
    // resume.location is "Gurugram, India"; schema.org wants the country as an ISO 3166 code.
    address: { "@type": "PostalAddress", addressLocality: resume.location.split(",")[0].trim(), addressCountry: "IN" },
    email: `mailto:${resume.email}`,
    url,
    sameAs: [resume.github, resume.linkedin],
  };
}

/** JSON for an inline <script type="application/ld+json">, safe against a closing </script> in any value. */
export const jsonLdText = (data: unknown): string => JSON.stringify(data).replace(/</g, "\\u003c");
