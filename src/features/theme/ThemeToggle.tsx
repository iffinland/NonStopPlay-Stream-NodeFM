import { THEME_PREFERENCES, type ThemePreference } from './theme';
import { useThemePreference } from './useTheme';

const LABELS: Record<ThemePreference, { label: string; title: string }> = {
  auto: { label: 'Auto', title: 'Follow the system light or dark setting' },
  light: { label: 'Light', title: 'Light theme' },
  dark: { label: 'Dark', title: 'Dark theme' },
};

export function ThemeToggle({ className = '' }: { className?: string }) {
  const [preference, setPreference] = useThemePreference();

  return (
    <div className={`theme-toggle ${className}`.trim()} role="group" aria-label="Color theme">
      {THEME_PREFERENCES.map((option) => {
        const { label, title } = LABELS[option];
        const active = option === preference;
        return (
          <button
            key={option}
            type="button"
            className={`theme-toggle__option${active ? ' theme-toggle__option--active' : ''}`}
            aria-pressed={active}
            title={title}
            onClick={() => setPreference(option)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
