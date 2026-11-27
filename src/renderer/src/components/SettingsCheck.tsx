interface Props {
  label: string
  hint: string
  checked: boolean
  onChange: (on: boolean) => void
}

/** one yes/no option of the settings window, with what it does written below it */
export function SettingsCheck({ label, hint, checked, onChange }: Props) {
  return (
    <label className="settings-row">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}
