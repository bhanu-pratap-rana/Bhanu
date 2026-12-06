// The Person record in the home page's JSON-LD (layout.tsx embeds it). Kept
// out of the layout so a test can read it: a layout file may export only the
// names Next defines.
import { currentRole, education, experience, identity, profile } from "./knowledge";

export function buildPersonJsonLd(siteUrl: string, imageUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: profile.name,
    alternateName: profile.nameHindi,
    // The official designation. What he works as goes in description and
    // hasOccupation: the two are different facts and are not merged.
    jobTitle: identity.designation,
    description: `${identity.positioning}. His official designation at ${currentRole.org} is ${identity.designation}.`,
    hasOccupation: {
      "@type": "Occupation",
      name: profile.title,
      description: `${identity.positioning}: RAG, AI agents, computer vision and Indic-language AI.`,
    },
    email: `mailto:${profile.email}`,
    url: siteUrl,
    image: imageUrl,
    address: {
      "@type": "PostalAddress",
      addressLocality: "Agra",
      addressRegion: "Uttar Pradesh",
      addressCountry: "IN",
    },
    worksFor: experience
      .filter((role) => role.period.endsWith("Present"))
      .map((role) => ({ "@type": "Organization", name: role.org })),
    alumniOf: [...new Set(education.map((entry) => entry.org))].map((name) => ({
      "@type": "EducationalOrganization",
      name,
    })),
    knowsLanguage: ["en", "hi"],
    sameAs: [profile.linkedin, profile.github],
    knowsAbout: [
      "Generative AI",
      "Retrieval-Augmented Generation",
      "AI Agents",
      "Computer Vision",
      "FastAPI",
      "Multilingual and Indic AI",
    ],
  };
}
