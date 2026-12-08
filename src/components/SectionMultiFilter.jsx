export default function SectionMultiFilter({ sections, selected, onChange }) {
  const summary = selected.length ? `${selected.length} classes selected` : 'All classes'
  const toggle = (key) =>
    onChange((current) =>
      current.includes(key) ? current.filter((value) => value !== key) : [...current, key]
    )

  return (
    <details className="inbox-filter">
      <summary aria-label="Filter by multiple class sections">
        <span>Class sections</span>
        <strong>{summary}</strong>
      </summary>
      <div className="inbox-filter-menu">
        <div className="inbox-filter-actions">
          <button type="button" onClick={() => onChange(sections.map((item) => item.key))}>
            Select all
          </button>
          <button type="button" onClick={() => onChange([])}>
            Clear
          </button>
        </div>
        {['PU1', 'PU2'].map((grade) => (
          <fieldset key={grade}>
            <legend>{grade === 'PU1' ? '11th' : '12th'}</legend>
            <div className="inbox-filter-options">
              {sections.filter((item) => item.grade === grade).map((item) => (
                <label key={item.key}>
                  <input
                    type="checkbox"
                    checked={selected.includes(item.key)}
                    onChange={() => toggle(item.key)}
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <p>Leave all unchecked to show every class.</p>
      </div>
    </details>
  )
}
