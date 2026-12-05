// Reading a student ID card from a camera frame. The card prints the roll
// number in large type with the name and class on the lines around it, so the
// parser keeps only what it can match against the roster; the coordinator
// confirms each field before the student is looked up.

const SECTION_LETTERS = new Set([
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P',
  'SA', 'SB', 'SC', 'SD', 'SE', 'SF', 'HA',
])

const NOISE = new Set([
  'KARNATAKA', 'GOVT', 'GOVERNMENT', 'PU', 'PUC', 'COLLEGE', 'PRE', 'UNIVERSITY',
  'STUDENT', 'IDENTITY', 'CARD', 'ID', 'NAME', 'CLASS', 'SEC', 'SECTION', 'ROLL',
  'NO', 'NUMBER', 'DEPT', 'DEPARTMENT', 'YEAR', 'BATCH', 'ADDRESS', 'PHONE', 'BLOOD',
  'GROUP', 'OF', 'THE', 'AND', 'SR',
])

export const classLabelOf = (grade, section) => `${grade === 'PU1' ? '11' : '12'}${section}`

// Upper case, one line at a time, keeping the marks a name or a roll may carry.
export const tidy = (text) =>
  String(text || '')
    .toUpperCase()
    .replace(/[|]/g, 'I')
    .replace(/[’‘`]/g, "'")
    .replace(/[^A-Z0-9'.:\-\n\r]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

// A printed roll is 26A141, a barcode roll is eight digits (26000406) and
// either may arrive inside a URL printed on the card's barcode.
export function readRollNo(text) {
  const compact = tidy(text).join('\n').replace(/[^A-Z0-9]/g, '')
  const alpha = compact.match(/26[A-Z]\d{3,4}/)
  if (alpha) return alpha[0]
  const digits = compact.match(/\d{8}/)
  return digits ? digits[0] : ''
}

export function readClassLabel(text) {
  const joined = tidy(text).join(' ')
  // "PU2 B" prints the grade as PU, "CLASS 11 A" and "12 SA" as 11 / 12.
  for (const match of joined.matchAll(/\bPU\s*([12])\s*-?\s*([A-Z]{1,2})\b/g)) {
    if (!SECTION_LETTERS.has(match[2])) continue
    return { grade: match[1] === '2' ? 'PU2' : 'PU1', section: match[2] }
  }
  for (const match of joined.matchAll(/\b(?:CLASS\s*|STD\s*)?(11|12)\s*-?\s*([A-Z]{1,2})\b/g)) {
    if (!SECTION_LETTERS.has(match[2])) continue
    return { grade: match[1] === '12' ? 'PU2' : 'PU1', section: match[2] }
  }
  return null
}

const looksLikeName = (line) => {
  const words = line.replace(/[.:/]/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0 || words.length > 6) return false
  const letters = words.filter((word) => /^[A-Z][A-Z'.-]+$/.test(word))
  if (letters.length !== words.length) return false
  if (words.every((word) => NOISE.has(word.replace(/\./g, '')))) return false
  if (NOISE.has(words[0].replace(/\./g, ''))) return false
  return line.replace(/[^A-Z]/g, '').length >= 4
}

export function readName(text, { rollNo = '' } = {}) {
  const lines = tidy(text).filter((line) => !rollNo || !line.includes(rollNo))
  const labelled = lines
    .map((line) => line.match(/^(?:STUDENT\s+)?NAME\s*[:-]?\s*(.+)$/))
    .find(Boolean)
  if (labelled) {
    const value = labelled[1].split(/\b(?:CLASS|SEC|ROLL|DOB|YEAR|BATCH|DEPT)\b/)[0]
    const cleaned = value.replace(/[^A-Z' .-]/g, ' ').replace(/\s+/g, ' ').trim()
    if (cleaned && looksLikeName(cleaned)) return cleaned
  }

  // Fall back to the longest line that reads like a name, never the school's.
  let best = ''
  for (const line of lines) {
    if (!looksLikeName(line)) continue
    if (/(?:KARNATAKA|COLLEGE|UNIVERSITY|STUDENT|CARD)/.test(line)) continue
    const cleaned = line.replace(/[.:/]/g, ' ').replace(/\s+/g, ' ').trim()
    if (cleaned.length > best.length) best = cleaned
  }
  return best
}

export function readCard(text) {
  const rollNo = readRollNo(text)
  const parts = readClassLabel(text)
  return {
    rollNo,
    name: readName(text, { rollNo }),
    classLabel: parts ? classLabelOf(parts.grade, parts.section) : '',
  }
}
