import { UNITS, UNIT_CODES, unitInfo, type Unit } from '../../shared/units.js';

export function UnitSelect({ value, onChange }: { value: Unit; onChange(unit: Unit): void }) {
  return (
    <select aria-label="Birim" value={value} onChange={(e) => onChange(e.target.value as Unit)}>
      {[false, true].map((foreign) => (
        <optgroup key={String(foreign)} label={foreign ? 'Yabancı ölçüler' : 'Ölçüler'}>
          {UNIT_CODES.filter((b) => Boolean(unitInfo(b).foreign) === foreign).map((b) => (
            <option key={b} value={b}>{UNITS[b].name}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
