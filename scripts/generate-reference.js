#!/usr/bin/env node
/**
 * Generate a beautiful reference.docx for Pandoc.
 * Run: node scripts/generate-reference.js
 */
import { Document, Packer, Paragraph, HeadingLevel, AlignmentType, convertInchesToTwip } from 'docx';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(__dirname, '..', 'src', 'core', 'templates', 'reference.docx');

const FONT_CN = 'PingFang SC';
const FONT_EN = 'Helvetica Neue';
const FONT_MONO = 'Menlo';
const COLOR_HEADING = '1A1A2E';
const COLOR_BODY = '37352F';
const COLOR_MUTED = '6B7280';
const COLOR_ACCENT = '7C3AED';

// Pandoc reads these style names from reference.docx
const doc = new Document({
  styles: {
    default: {
      document: {
        run: {
          font: { ascii: FONT_EN, eastAsia: FONT_CN, hAnsi: FONT_EN },
          size: 22, // 11pt
          color: COLOR_BODY,
        },
        paragraph: {
          spacing: { line: 360, before: 60, after: 120 }, // 1.5x line spacing
        },
      },
      heading1: {
        run: {
          font: { ascii: FONT_EN, eastAsia: FONT_CN, hAnsi: FONT_EN },
          size: 56, // 28pt
          bold: true,
          color: COLOR_HEADING,
        },
        paragraph: {
          spacing: { before: 480, after: 240 },
        },
      },
      heading2: {
        run: {
          font: { ascii: FONT_EN, eastAsia: FONT_CN, hAnsi: FONT_EN },
          size: 40, // 20pt
          bold: true,
          color: COLOR_HEADING,
        },
        paragraph: {
          spacing: { before: 400, after: 200 },
        },
      },
      heading3: {
        run: {
          font: { ascii: FONT_EN, eastAsia: FONT_CN, hAnsi: FONT_EN },
          size: 32, // 16pt
          bold: true,
          color: '333333',
        },
        paragraph: {
          spacing: { before: 320, after: 160 },
        },
      },
      heading4: {
        run: {
          font: { ascii: FONT_EN, eastAsia: FONT_CN, hAnsi: FONT_EN },
          size: 28, // 14pt
          bold: true,
          color: '444444',
        },
        paragraph: {
          spacing: { before: 240, after: 120 },
        },
      },
    },
    paragraphStyles: [
      {
        id: 'BlockText',
        name: 'Block Text',
        basedOn: 'Normal',
        run: {
          font: { ascii: FONT_EN, eastAsia: FONT_CN, hAnsi: FONT_EN },
          italics: true,
          color: '4C1D95',
          size: 22,
        },
        paragraph: {
          indent: { left: convertInchesToTwip(0.4), right: convertInchesToTwip(0.2) },
          spacing: { before: 200, after: 200, line: 360 },
        },
      },
      {
        id: 'SourceCode',
        name: 'Source Code',
        basedOn: 'Normal',
        run: {
          font: { ascii: FONT_MONO, eastAsia: FONT_MONO, hAnsi: FONT_MONO },
          size: 19, // 9.5pt
          color: '24292E',
        },
        paragraph: {
          spacing: { before: 120, after: 120, line: 280 },
          indent: { left: convertInchesToTwip(0.2) },
        },
      },
      {
        id: 'FirstParagraph',
        name: 'First Paragraph',
        basedOn: 'Normal',
        run: {
          font: { ascii: FONT_EN, eastAsia: FONT_CN, hAnsi: FONT_EN },
          size: 22,
          color: COLOR_BODY,
        },
        paragraph: {
          spacing: { before: 60, after: 120, line: 360 },
        },
      },
      {
        id: 'BodyText',
        name: 'Body Text',
        basedOn: 'Normal',
        run: {
          font: { ascii: FONT_EN, eastAsia: FONT_CN, hAnsi: FONT_EN },
          size: 22,
          color: COLOR_BODY,
        },
        paragraph: {
          spacing: { before: 60, after: 120, line: 360 },
        },
      },
      {
        id: 'TableCaption',
        name: 'Table Caption',
        basedOn: 'Normal',
        run: {
          font: { ascii: FONT_EN, eastAsia: FONT_CN, hAnsi: FONT_EN },
          size: 20,
          color: COLOR_MUTED,
          italics: true,
        },
        paragraph: {
          spacing: { before: 120, after: 60 },
          alignment: AlignmentType.CENTER,
        },
      },
    ],
    characterStyles: [
      {
        id: 'VerbatimChar',
        name: 'Verbatim Char',
        run: {
          font: { ascii: FONT_MONO, eastAsia: FONT_MONO, hAnsi: FONT_MONO },
          size: 20,
          color: 'EB5757',
        },
      },
    ],
  },
  sections: [
    {
      properties: {
        page: {
          margin: {
            top: convertInchesToTwip(1),
            bottom: convertInchesToTwip(1),
            left: convertInchesToTwip(1.2),
            right: convertInchesToTwip(1.2),
          },
        },
      },
      children: [
        new Paragraph({ text: ' ', heading: HeadingLevel.HEADING_1 }),
        new Paragraph({ text: ' ' }),
      ],
    },
  ],
});

const buffer = await Packer.toBuffer(doc);
await fs.writeFile(OUTPUT, buffer);
console.log(`Generated: ${OUTPUT} (${buffer.length} bytes)`);
