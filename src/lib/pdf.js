// A tiny PDF writer for the report downloads. It draws a title, a few subtitle
// lines and a text table in Helvetica, and paginates automatically, so the app
// does not need a PDF dependency or a server round-trip to export a report.

const PAGE = { width: 842, height: 595, margin: 32 }
const ROW_HEIGHT = 18
const FONT_SIZE = 9

// PDF text strings are Latin-1: anything else would corrupt the file.
const latin = (value) =>
  String(value ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')

const pdfString = (value) =>
  latin(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

const fit = (value, width, size = FONT_SIZE) => {
  const max = Math.max(3, Math.floor(width / (size * 0.5)) - 1)
  const text = latin(value)
  return text.length > max ? `${text.slice(0, max - 2)}..` : text
}

// Widths follow the longest value in each column so the sheet stays readable.
const widthsFor = (columns, rows, available) => {
  const weights = columns.map((column, index) => {
    const longest = rows.reduce(
      (max, row) => Math.max(max, String(row[index] ?? '').length),
      String(column).length
    )
    return Math.min(Math.max(longest, 8), 44)
  })
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  return weights.map((weight) => (weight / total) * available)
}

const escapePdf = (value) => pdfString(value)

function buildContent({ title, subtitle = [], columns, rows, pageIndex, totalPages, widths }) {
  const parts = []
  const left = PAGE.margin
  const right = PAGE.margin + widths.reduce((sum, width) => sum + width, 0)
  let y = PAGE.height - PAGE.margin

  const line = (text, size, font, x, at) => {
    parts.push(`BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${at.toFixed(2)} Tm (${escapePdf(text)}) Tj ET`)
  }
  const rule = (at, from, to, shade = 0.85) => {
    parts.push(`${shade} ${shade} ${shade} rg ${from.toFixed(2)} ${(at - 3).toFixed(2)} ${(to - from).toFixed(2)} 0.6 re f 0 0 0 rg`)
  }

  if (pageIndex === 0) {
    line(title, 15, 'F2', left, y - 12)
    y -= 30
    subtitle.forEach((text) => {
      line(text, 9.5, 'F1', left, y)
      y -= 14
    })
    y -= 6
  }

  // Table header
  let x = left
  columns.forEach((column, index) => {
    line(fit(column, widths[index]), 9, 'F2', x, y)
    x += widths[index]
  })
  rule(y, left, right)
  y -= ROW_HEIGHT

  rows.forEach((row) => {
    let cellX = left
    row.forEach((cell, index) => {
      line(fit(cell, widths[index]), FONT_SIZE, 'F1', cellX, y)
      cellX += widths[index]
    })
    y -= ROW_HEIGHT
  })

  line(`Page ${pageIndex + 1} of ${totalPages}`, 8, 'F1', right - 52, PAGE.margin - 12)
  return parts.join('\n')
}

export function downloadTablePdf({ filename = 'report.pdf', title, subtitle = [], columns, rows }) {
  const available = PAGE.width - PAGE.margin * 2
  const widths = widthsFor(columns, rows, available)
  const firstPageRows = Math.floor((PAGE.height - PAGE.margin * 2 - 96) / ROW_HEIGHT)
  const laterPageRows = Math.floor((PAGE.height - PAGE.margin * 2 - 46) / ROW_HEIGHT)

  const pages = []
  let cursor = 0
  if (rows.length === 0) {
    pages.push([])
  } else {
    while (cursor < rows.length) {
      const take = pages.length === 0 ? firstPageRows : laterPageRows
      pages.push(rows.slice(cursor, cursor + take))
      cursor += take
    }
  }

  const bodies = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [] /Count 0 >>', // filled once the pages exist
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ]

  const pageIds = []
  pages.forEach((pageRows, index) => {
    const content = buildContent({
      title,
      subtitle,
      columns,
      rows: pageRows,
      pageIndex: index,
      totalPages: pages.length,
      widths,
    })
    const streamId = bodies.push(`<< /Length ${BufferLength(content)} >>\nstream\n${content}\nendstream`)
    const pageId = bodies.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`
    )
    pageIds.push(pageId)
  })

  bodies[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`

  // Assemble the file, recording each object's byte offset for the xref table.
  const encoder = new TextEncoder()
  let file = '%PDF-1.4\n'
  const offsets = [0]
  bodies.forEach((body, index) => {
    offsets.push(encoder.encode(file).length)
    file += `${index + 1} 0 obj\n${body}\nendobj\n`
  })

  const xrefStart = encoder.encode(file).length
  file += `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n`
  for (let index = 1; index <= bodies.length; index += 1) {
    file += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`
  }
  file +=
    `trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`

  const blob = new Blob([encoder.encode(file)], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

// Content streams hold ASCII only, so the byte length is the string length.
function BufferLength(text) {
  return new TextEncoder().encode(text).length
}
