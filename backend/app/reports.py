"""Write the local, text-only briefing without an image-processing dependency."""
from io import BytesIO

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

PAGE_HEIGHT = 841.89
PAGE_WIDTH = 595.28
REPORT_TITLE = 'ResQ-Dispatch operations report'
METRICS = ('total', 'active', 'critical', 'completed', 'available_responders',
           'utilization', 'average_waiting', 'estimated_response_time')


def operations_pdf(data, stamp):
    writer = PdfWriter()
    writer.add_metadata({'/Title': REPORT_TITLE})
    resources = DictionaryObject({NameObject('/Font'): DictionaryObject({
        NameObject('/Body'): _font('/Helvetica'),
        NameObject('/Heading'): _font('/Helvetica-Bold'),
    })})
    rows = []

    def line(offset, text, size=9, bold=False):
        # Hex text keeps user-entered characters out of PDF operator syntax.
        literal = text.encode('cp1252', errors='replace').hex()
        font = '/Heading' if bold else '/Body'
        rows.append(f'BT {font} {size} Tf 36 {PAGE_HEIGHT-offset:.2f} Td <{literal}> Tj ET')

    def title():
        line(45, REPORT_TITLE, 18, bold=True)
        line(63, 'SYNTHETIC EDUCATIONAL DATA - Not connected to emergency services')
        line(79, stamp)
        line(95, data['scenario']['name'])

    def finish_page():
        page = writer.add_blank_page(width=PAGE_WIDTH, height=PAGE_HEIGHT)
        page[NameObject('/Resources')] = resources
        content = DecodedStreamObject()
        content.set_data(('\n'.join(rows) + '\n').encode('ascii'))
        page.replace_contents(content)
        rows.clear()

    title()
    offset = 122
    for key in METRICS:
        line(offset, f'{key.replace("_", " ").title()}: {data["metrics"][key]}', 10)
        offset += 16
    offset += 14
    line(offset, 'Incident summary', 10, bold=True)
    offset += 20
    for inc in data['incidents']:
        if offset > PAGE_HEIGHT - 50:
            finish_page()
            title()
            offset = 125
        text = f'{inc["id"]} | {inc["type"]} | {inc["severity"]} | {inc["status"]} | affected {inc["affected"]}'
        line(offset, text[:120], 8)
        offset += 14
    finish_page()
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def _font(name):
    return DictionaryObject({
        NameObject('/Type'): NameObject('/Font'),
        NameObject('/Subtype'): NameObject('/Type1'),
        NameObject('/BaseFont'): NameObject(name),
        NameObject('/Encoding'): NameObject('/WinAnsiEncoding'),
    })
