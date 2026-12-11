/**
 * 5x7 LED dot-matrix pixel font for rendering glowing 3D "MERRY CHRISTMAS!" text.
 */
const GLYPHS: Record<string, string[]> = {
  M: [
    '10001',
    '11011',
    '10101',
    '10001',
    '10001',
    '10001',
    '10001',
  ],
  E: [
    '11111',
    '10000',
    '10000',
    '11110',
    '10000',
    '10000',
    '11111',
  ],
  R: [
    '11110',
    '10001',
    '10001',
    '11110',
    '10100',
    '10010',
    '10001',
  ],
  Y: [
    '10001',
    '10001',
    '01010',
    '00100',
    '00100',
    '00100',
    '00100',
  ],
  C: [
    '01110',
    '10001',
    '10000',
    '10000',
    '10000',
    '10001',
    '01110',
  ],
  H: [
    '10001',
    '10001',
    '10001',
    '11111',
    '10001',
    '10001',
    '10001',
  ],
  I: [
    '11111',
    '00100',
    '00100',
    '00100',
    '00100',
    '00100',
    '11111',
  ],
  S: [
    '01111',
    '10000',
    '10000',
    '01110',
    '00001',
    '00001',
    '11110',
  ],
  T: [
    '11111',
    '00100',
    '00100',
    '00100',
    '00100',
    '00100',
    '00100',
  ],
  A: [
    '01110',
    '10001',
    '10001',
    '11111',
    '10001',
    '10001',
    '10001',
  ],
  '!': [
    '00100',
    '00100',
    '00100',
    '00100',
    '00100',
    '00000',
    '00100',
  ],
  ' ': [
    '000',
    '000',
    '000',
    '000',
    '000',
    '000',
    '000',
  ],
};

export interface TextDotPoint {
  x: number;
  y: number;
  z: number;
  charIndex: number;
  lineIndex: number;
  phase: number;
}

/**
 * Generates high-density LED dot-matrix points for stacked multi-line text
 * positioned cleanly in 3D space beside the tree crown.
 */
export function generateLedTextDots(
  lines: string[],
  originX: number,
  originY: number,
  originZ: number,
  pixelStep: number,
  lineGap: number
): TextDotPoint[] {
  const dots: TextDotPoint[] = [];

  lines.forEach((line, lineIdx) => {
    const chars = line.toUpperCase().split('');
    // Compute total width of this line in glyph pixels
    let totalCols = 0;
    for (let i = 0; i < chars.length; i++) {
      const g = GLYPHS[chars[i]] ?? GLYPHS[' '];
      totalCols += g[0].length + (i < chars.length - 1 ? 1.25 : 0);
    }

    let cursorCol = 0;
    const baseY = originY - lineIdx * (7 * pixelStep + lineGap);

    chars.forEach((ch, charIdx) => {
      const glyph = GLYPHS[ch] ?? GLYPHS[' '];
      const cols = glyph[0].length;

      for (let row = 0; row < glyph.length; row++) {
        for (let col = 0; col < cols; col++) {
          if (glyph[row][col] === '1') {
            const px = originX + (cursorCol + col) * pixelStep;
            const py = baseY + (6 - row) * pixelStep;
            // Subtle 2-layer depth extrusion so the LED sign feels truly 3D
            dots.push({
              x: px,
              y: py,
              z: originZ,
              charIndex: charIdx,
              lineIndex: lineIdx,
              phase: (cursorCol + col) * 0.14 + row * 0.22 + lineIdx * 1.1,
            });
            dots.push({
              x: px + 0.5,
              y: py + 0.5,
              z: originZ - 3.5,
              charIndex: charIdx,
              lineIndex: lineIdx,
              phase: (cursorCol + col) * 0.14 + row * 0.22 + lineIdx * 1.1 + 0.5,
            });
          }
        }
      }
      cursorCol += cols + 1.25;
    });
  });

  return dots;
}
