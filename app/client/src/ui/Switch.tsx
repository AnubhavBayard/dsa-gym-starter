import type React from 'react';

/** An on/off switch: a checkbox with role="switch" and a visible label. `tip` feeds the tooltip. */
export function Switch({ checked, onChange, tip, disabled, children }: {
  checked: boolean; onChange(checked: boolean): void; tip?: string; disabled?: boolean; children: React.ReactNode;
}) {
  return (
    <label className="switch-field" data-tip={tip}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className={`switch ${checked ? 'is-on' : ''}`} aria-hidden="true"><i /></span>{children}
    </label>
  );
}
