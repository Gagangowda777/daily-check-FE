let xlsxModule = null

async function getXLSX() {
  if (!xlsxModule) {
    xlsxModule = await import('xlsx')
  }
  return xlsxModule
}

// Column titles the daily-check workbook uses. A workbook often carries a
// heading band above the real header, so the header row is found by looking for
// these words instead of trusting the first row of the sheet.
const HEADER_HINTS = [
  'roll',
  'rn',
  'name',
  'sec',
  'class',
  'section',
  'reason',
  'remark',
  'noc',
  'subject',
  'nc',
  'count',
  'student',
  'bus',
  'route',
  'arrival',
  'grade',
  'usn',
  'reg',
]

const headerKeys = (cells) => {
  const seen = new Map()
  return cells.map((cell, index) => {
    const label = String(cell ?? '').trim() || `Column ${index + 1}`
    const count = (seen.get(label) || 0) + 1
    seen.set(label, count)
    return count === 1 ? label : `${label} ${count}`
  })
}

const lookupHeaderRow = (grid) => {
  const scored = grid.slice(0, 15).map((cells, index) => {
    const filled = cells.filter((cell) => String(cell ?? '').trim())
    const hits = filled.filter((cell) =>
      HEADER_HINTS.some((hint) => String(cell).toLowerCase().includes(hint))
    ).length
    return { index, filled: filled.length, hits }
  })
  const titled = scored.find((row) => row.filled >= 2 && row.hits >= Math.min(2, row.filled))
  if (titled) return titled.index
  const anyTwo = scored.find((row) => row.filled >= 2)
  return anyTwo ? anyTwo.index : -1
}

/**
 * Reads an uploaded Excel or CSV File object and returns parsed sheet data.
 * Title rows above a sheet's header are skipped, and every sheet also reports
 * the column titles it found so a failed upload can say what was in the file.
 */
export async function parseExcelFile(file) {
  const XLSX = await getXLSX()
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array' })
  const result = {
    fileName: file.name,
    sheetNames: workbook.SheetNames,
    sheets: {},
    columns: {},
  }

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName]
    const grid = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      defval: '',
      blankrows: false,
    })
    const headerRow = lookupHeaderRow(grid)
    if (headerRow === -1) {
      result.sheets[sheetName] = []
      result.columns[sheetName] = []
      continue
    }

    // The rows below the header are read cell by cell, so a header anywhere
    // in the sheet is used exactly as it is written.
    const keys = headerKeys(grid[headerRow])
    const rawRows = grid
      .slice(headerRow + 1)
      .filter((cells) => cells.some((cell) => String(cell ?? '').trim()))
      .map((cells) => Object.fromEntries(keys.map((key, index) => [key, cells[index] ?? ''])))

    result.sheets[sheetName] = rawRows
    result.columns[sheetName] = keys
  }

  return result
}

/**
 * Parses tab-separated or comma-separated clipboard text (copied from Excel).
 */
export function parsePastedExcelText(text) {
  if (!text || !text.trim()) return []
  const lines = text.trim().split(/\r?\n/)
  if (lines.length === 0) return []

  const separator = lines[0].includes('\t') ? '\t' : ','
  return lines.map((line) => line.split(separator).map((c) => c.trim()))
}
