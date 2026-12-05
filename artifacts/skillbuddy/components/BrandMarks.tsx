/**
 * BrandMarks — the REAL Google and Apple marks as SVG.
 *
 * The official Google "G" is four coloured paths (#4285F4, #EA4335, #FBBC05,
 * #34A853); the Apple glyph is the standard mark. Neither is an icon-font
 * glyph, so no single tint flattens them. react-native-svg is already a
 * dependency of this app.
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

/** Official multicolour Google "G". */
export function GoogleMark({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.66-.22-2.45H12v4.63h6.46c-.28 1.5-1.12 2.77-2.38 3.62v3h3.85c2.25-2.07 3.59-5.12 3.59-8.8z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.93-2.93l-3.85-3c-1.07.72-2.44 1.15-4.08 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.1C3.26 21.3 7.31 24 12 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.27 14.26a7.2 7.2 0 0 1 0-4.52v-3.1H1.29a12 12 0 0 0 0 10.72l3.98-3.1z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.64l3.98 3.1C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </Svg>
  );
}

/**
 * The official Apple glyph. It is black by definition; `color` exists only so
 * the mark stays visible on the dark theme (white), never to recolour it.
 */
export function AppleMark({ size = 22, color = '#000000' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path
        fill={color}
        d="M16.365 1.43c0 1.14-.42 2.2-1.25 3.03-.84.84-1.94 1.33-3.05 1.24a3.6 3.6 0 0 1 1.27-2.99c.86-.8 2.05-1.26 3.03-1.28zM20.9 17.1c-.5 1.16-.74 1.68-1.38 2.7-.9 1.42-2.16 3.2-3.73 3.21-1.39.01-1.75-.9-3.64-.89-1.89.01-2.29.9-3.68.89-1.57-.01-2.77-1.61-3.67-3.03-2.5-3.96-2.76-8.6-1.22-11.07 1.09-1.75 2.82-2.78 4.45-2.78 1.65 0 2.69.9 4.06.9 1.33 0 2.14-.9 4.05-.9 1.45 0 2.98.79 4.07 2.15-3.58 1.96-3 7.07.69 8.82z"
      />
    </Svg>
  );
}
