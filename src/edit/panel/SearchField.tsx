import type { FC, KeyboardEvent, Ref } from 'react';
import { mdiClose, mdiMagnify } from '@mdi/js';
import { Icon } from '../../components/Icon';

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  // The arrow down goes to what was found, and so does Enter.
  onDown?: () => void;
  autoFocus?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export const SearchField: FC<SearchFieldProps> = ({
  value,
  onChange,
  label,
  placeholder,
  onDown,
  autoFocus,
  ref,
}) => {
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.key === 'ArrowDown' || e.key === 'Enter') && onDown) {
      e.preventDefault();
      onDown();
    }
    // First the text, then the window it is in.
    if (e.key === 'Escape' && value !== '') {
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      onChange('');
    }
  };
  return (
    <div className="ed-search">
      <Icon path={mdiMagnify} size={18} />
      <input
        ref={ref}
        type="text"
        role="searchbox"
        className="ed-input ed-search__input"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        data-autofocus={autoFocus || undefined}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {value !== '' && (
        <button
          type="button"
          className="ed-icon-btn ed-search__clear"
          aria-label="Clear the search"
          onClick={(e) => {
            // It goes away with the keyboard on it, and the next word would be a shortcut.
            e.currentTarget.parentElement?.querySelector('input')?.focus();
            onChange('');
          }}
        >
          <Icon path={mdiClose} size={16} />
        </button>
      )}
    </div>
  );
};
