/**
 * Builder for the locales whose approved legal text has not been supplied.
 *
 * The STRUCTURE (headings and section order) matches English so the page is
 * navigable; every paragraph says, in the target language, that it is a
 * placeholder awaiting the company's approved translation. Nothing is invented
 * and nothing pretends to be legal text.
 */
import type { LegalContent } from './types';
import { en } from './en';

export function buildPlaceholderContent(languageName: string): LegalContent {
  const note = `[Placeholder — replace with approved ${languageName} text.]`;
  const clone = (doc: LegalContent[keyof LegalContent]) => ({
    titleKey: doc.titleKey,
    intro: note,
    sections: doc.sections.map((section) => ({
      heading: section.heading,
      paragraphs: [note],
    })),
  });
  return {
    terms: clone(en.terms),
    privacy: clone(en.privacy),
    about: clone(en.about),
  };
}
