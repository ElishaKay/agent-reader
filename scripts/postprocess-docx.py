#!/usr/bin/env python3
"""Post-process a Pandoc-generated .docx to style tables like the PDF output.
Usage: python3 scripts/postprocess-docx.py <input.docx> [output.docx]
If output is omitted, overwrites input in-place.
"""
import sys
from docx import Document
from docx.shared import Pt, RGBColor, Emu
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn, nsdecls
from docx.oxml import parse_xml

BORDER_COLOR = '999999'   # medium gray border, visible when printed
HEADER_BG = 'F5F3FF'      # light purple, same as PDF
HEADER_TEXT = RGBColor(0x4C, 0x1D, 0x95)  # deep purple
QUOTE_BORDER = '7C3AED'   # vivid purple for blockquote left border
QUOTE_BG = 'F5F3FF'       # light purple background
QUOTE_TEXT = RGBColor(0x4C, 0x1D, 0x95)   # purple text


def set_cell_border(cell, **kwargs):
    """Set cell borders. kwargs: top, bottom, left, right, each a dict with sz, color, val."""
    tc = cell._tc
    tcPr = tc.tcPr
    if tcPr is None:
        tcPr = parse_xml(f'<w:tcPr {nsdecls("w")}/>')
        tc.insert(0, tcPr)
    tcBorders = tcPr.find(qn('w:tcBorders'))
    if tcBorders is None:
        tcBorders = parse_xml(f'<w:tcBorders {nsdecls("w")}/>')
        tcPr.append(tcBorders)
    for edge, attrs in kwargs.items():
        el = tcBorders.find(qn(f'w:{edge}'))
        if el is None:
            el = parse_xml(f'<w:{edge} {nsdecls("w")}/>')
            tcBorders.append(el)
        for k, v in attrs.items():
            el.set(qn(f'w:{k}'), str(v))


def set_cell_shading(cell, fill_color):
    tc = cell._tc
    tcPr = tc.tcPr
    if tcPr is None:
        tcPr = parse_xml(f'<w:tcPr {nsdecls("w")}/>')
        tc.insert(0, tcPr)
    old = tcPr.find(qn('w:shd'))
    if old is not None:
        tcPr.remove(old)
    tcPr.append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_color}" w:val="clear"/>'))


BORDER_THIN = {'sz': '6', 'color': BORDER_COLOR, 'val': 'single', 'space': '0'}
BORDER_NONE = {'sz': '0', 'color': 'auto', 'val': 'none', 'space': '0'}


def style_table(table):
    """Style table to match PDF: header purple bg+bold+centered, body left-aligned, clean borders."""
    # Full width
    tbl = table._tbl
    tblPr = tbl.tblPr
    if tblPr is None:
        tblPr = parse_xml(f'<w:tblPr {nsdecls("w")}/>')
        tbl.insert(0, tblPr)
    tblW = tblPr.find(qn('w:tblW'))
    if tblW is None:
        tblW = parse_xml(f'<w:tblW {nsdecls("w")} w:w="5000" w:type="pct"/>')
        tblPr.append(tblW)
    else:
        tblW.set(qn('w:w'), '5000')
        tblW.set(qn('w:type'), 'pct')

    # Remove default table borders
    old_borders = tblPr.find(qn('w:tblBorders'))
    if old_borders is not None:
        tblPr.remove(old_borders)

    # Set default cell margins (breathing room!) — top/bottom 80twip, left/right 120twip
    old_margins = tblPr.find(qn('w:tblCellMar'))
    if old_margins is not None:
        tblPr.remove(old_margins)
    tblPr.append(parse_xml(
        f'<w:tblCellMar {nsdecls("w")}>'
        f'  <w:top w:w="100" w:type="dxa"/>'
        f'  <w:bottom w:w="100" w:type="dxa"/>'
        f'  <w:left w:w="140" w:type="dxa"/>'
        f'  <w:right w:w="140" w:type="dxa"/>'
        f'</w:tblCellMar>'
    ))

    nrows = len(table.rows)
    if nrows == 0:
        return

    ncols = len(table.columns) if table.columns else 0

    # Disable AutoFit so Word respects Pandoc's column widths
    old_layout = tblPr.find(qn('w:tblLayout'))
    if old_layout is not None:
        tblPr.remove(old_layout)
    tblPr.append(parse_xml(f'<w:tblLayout {nsdecls("w")} w:type="fixed"/>'))

    for ri, row in enumerate(table.rows):
        is_header = (ri == 0)

        for ci, cell in enumerate(row.cells):
            # Borders: all borders (full grid) so they print visibly
            borders = {
                'top': BORDER_THIN,
                'bottom': BORDER_THIN,
                'left': BORDER_THIN,
                'right': BORDER_THIN,
            }
            # Header bottom border slightly thicker
            if is_header:
                borders['bottom'] = {'sz': '8', 'color': '888888', 'val': 'single', 'space': '0'}
            set_cell_border(cell, **borders)

            # Force Word to allow line-breaking inside long Latin words/code
            # This prevents long code strings from crushing other columns
            for p in cell.paragraphs:
                pPr = p._p.get_or_add_pPr()
                # w:wordWrap w:val="0" = allow break in middle of words
                old_ww = pPr.find(qn('w:wordWrap'))
                if old_ww is not None:
                    pPr.remove(old_ww)
                pPr.append(parse_xml(f'<w:wordWrap {nsdecls("w")} w:val="0"/>'))

            if is_header:
                set_cell_shading(cell, HEADER_BG)
                for p in cell.paragraphs:
                    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    for run in p.runs:
                        run.bold = True
                        run.font.color.rgb = HEADER_TEXT
                        run.font.size = Pt(10.5)
            else:
                for p in cell.paragraphs:
                    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    for run in p.runs:
                        run.font.size = Pt(10.5)


def style_blockquote(paragraph):
    """Style Block Text paragraphs: purple left border + light purple bg, like PDF AI insight card."""
    pPr = paragraph._p.get_or_add_pPr()

    # Light purple background shading
    old_shd = pPr.find(qn('w:shd'))
    if old_shd is not None:
        pPr.remove(old_shd)
    pPr.append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="{QUOTE_BG}" w:val="clear"/>'))

    # Purple left border only (4pt = 32 eighths of a point)
    old_borders = pPr.find(qn('w:pBorders'))
    if old_borders is not None:
        pPr.remove(old_borders)
    pPr.append(parse_xml(
        f'<w:pBorders {nsdecls("w")}>'
        f'  <w:left w:val="single" w:sz="24" w:space="8" w:color="{QUOTE_BORDER}"/>'
        f'  <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        f'  <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        f'  <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        f'</w:pBorders>'
    ))

    # Left indent for breathing room
    old_ind = pPr.find(qn('w:ind'))
    if old_ind is not None:
        pPr.remove(old_ind)
    pPr.append(parse_xml(f'<w:ind {nsdecls("w")} w:left="360" w:right="180"/>'))

    # Purple text color
    for run in paragraph.runs:
        run.font.color.rgb = QUOTE_TEXT


HEADING_SIZES = {
    'Heading1': Pt(20),
    'Heading2': Pt(16),
    'Heading3': Pt(14),
    'Heading4': Pt(12),
    'Heading5': Pt(11),
    'Heading6': Pt(10.5),
}
HEADING_COLOR = RGBColor(0x11, 0x11, 0x11)
BODY_FONT_SIZE = Pt(11)
BODY_TEXT_COLOR = RGBColor(0x33, 0x33, 0x33)


def style_heading(paragraph):
    """Clean up heading: remove background shading, set proper font size and color."""
    pPr = paragraph._p.get_or_add_pPr()

    # Remove any background shading (green/colored bg from reference.docx)
    old_shd = pPr.find(qn('w:shd'))
    if old_shd is not None:
        pPr.remove(old_shd)
    # Set transparent background explicitly
    pPr.append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="auto" w:val="clear"/>'))

    # Add spacing: before heading + after heading for breathing room
    style_id = paragraph.style.style_id if paragraph.style else ''
    target_size = HEADING_SIZES.get(style_id, Pt(14))

    # Heading spacing: compact — less space before/after
    old_spacing = pPr.find(qn('w:spacing'))
    if old_spacing is not None:
        pPr.remove(old_spacing)
    if style_id == 'Heading1':
        pPr.append(parse_xml(f'<w:spacing {nsdecls("w")} w:before="120" w:after="80" w:line="276" w:lineRule="auto"/>'))
    elif style_id == 'Heading2':
        pPr.append(parse_xml(f'<w:spacing {nsdecls("w")} w:before="200" w:after="60" w:line="276" w:lineRule="auto"/>'))
    else:
        pPr.append(parse_xml(f'<w:spacing {nsdecls("w")} w:before="160" w:after="40" w:line="276" w:lineRule="auto"/>'))

    for run in paragraph.runs:
        run.bold = True
        run.font.size = target_size
        run.font.color.rgb = HEADING_COLOR


def style_body_paragraph(paragraph):
    """Set body text: comfortable line spacing and paragraph spacing."""
    pPr = paragraph._p.get_or_add_pPr()

    # Line spacing: 1.6x (384 = 240 * 1.6) for readability
    old_spacing = pPr.find(qn('w:spacing'))
    if old_spacing is not None:
        pPr.remove(old_spacing)
    pPr.append(parse_xml(
        f'<w:spacing {nsdecls("w")} w:line="384" w:lineRule="auto" w:after="120"/>'
    ))

    for run in paragraph.runs:
        if run.font.size is None:
            run.font.size = BODY_FONT_SIZE
        if run.font.color.rgb is None:
            run.font.color.rgb = BODY_TEXT_COLOR


CODE_BG = 'F4F4F5'       # light gray background for code blocks
CODE_FONT_NAME = 'Consolas'
CODE_FONT_SIZE = Pt(10)


def style_code_block(paragraph):
    """Style code block paragraphs: gray background, monospace font, compact spacing."""
    pPr = paragraph._p.get_or_add_pPr()

    # Gray background shading
    old_shd = pPr.find(qn('w:shd'))
    if old_shd is not None:
        pPr.remove(old_shd)
    pPr.append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="{CODE_BG}" w:val="clear"/>'))

    # Compact line spacing
    old_spacing = pPr.find(qn('w:spacing'))
    if old_spacing is not None:
        pPr.remove(old_spacing)
    pPr.append(parse_xml(
        f'<w:spacing {nsdecls("w")} w:line="260" w:lineRule="auto" w:before="0" w:after="0"/>'
    ))

    for run in paragraph.runs:
        run.font.name = CODE_FONT_NAME
        run.font.size = CODE_FONT_SIZE


def process(input_path, output_path=None):
    if output_path is None:
        output_path = input_path
    doc = Document(input_path)

    # Style tables
    for table in doc.tables:
        style_table(table)

    # Style headings: remove background color, set proper sizes
    for paragraph in doc.paragraphs:
        style = paragraph.style
        if style and style.style_id in HEADING_SIZES:
            style_heading(paragraph)
        elif style and style.style_id == 'BlockText':
            style_blockquote(paragraph)
        elif style and style.style_id in ('BodyText', 'Normal', 'FirstParagraph', 'Compact'):
            style_body_paragraph(paragraph)
        elif style and style.style_id == 'SourceCode':
            style_code_block(paragraph)

    doc.save(output_path)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Usage: postprocess-docx.py <input.docx> [output.docx]")
        sys.exit(1)
    inp = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else None
    process(inp, out)
    print(f"Processed: {out or inp}")