import { accentPresets, accentTheme } from '../shared/appearance';

export default function AccentPicker({ value, onChange, theme, t }) {
  return (
    <div className="accent-picker">
      <div className="accent-swatches" role="group" aria-label={t('accentColor')}>
        {accentPresets.map((color, index) => (
          <button
            key={color}
            type="button"
            style={{ '--swatch': color }}
            aria-label={t(`accentNames.${index}`)}
            aria-pressed={value.toLowerCase() === color}
            onClick={() => onChange(color)}
          />
        ))}
        <label className="custom-accent">
          {t('customColor')}
          <input
            type="color"
            aria-label={t('customColor')}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
      </div>
      <div className="accent-preview" style={accentTheme(value, theme)}>
        <span className="accent-preview-action">{t('accentPreview')}</span>
        <span>{t('accentHelp')}</span>
      </div>
    </div>
  );
}
