export type LegalDocKey = 'terms' | 'privacy' | 'about';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalDoc {
  titleKey: string;
  intro: string;
  sections: LegalSection[];
}

export type LegalContent = Record<LegalDocKey, LegalDoc>;
