import { useState, type FC } from 'react';
import { Field, FieldSet } from './Field';
import { TextField } from './TextField';

interface Action {
  domain: string;
  service: string;
  data?: Record<string, unknown>;
}

interface ActionFieldProps {
  label: string;
  empty?: string;
  value: unknown;
  // The pane passes data along.
  hasData: boolean;
  onChange: (value: Action | undefined) => void;
}

const textOf = (value: unknown): string => {
  const { domain, service } = (value ?? {}) as Partial<Action>;
  return domain && service ? `${domain}.${service}` : '';
};

// An action of Home Assistant's, under the name it has there: cover.toggle. The one place
// where somebody may write JSON, for the data of an action that needs some. Whoever wants
// this has it from the developer tools, where it looks the same.
export const ActionField: FC<ActionFieldProps> = ({ label, empty, value, hasData, onChange }) => {
  const saved = textOf(value);
  const data = (value as Action | undefined)?.data;
  const [draft, setDraft] = useState<string | null>(null);
  const [json, setJson] = useState<string | null>(null);
  const [isOdd, setIsOdd] = useState(false);

  // What is there is no action yet. Notes to self: it stays in the field with a word about
  // it. It was thrown away once, and somebody believed that the button had its action.
  const isOddName = draft !== null && draft.trim() !== '' && draft.trim() !== saved;
  const [hasLeft, setHasLeft] = useState(false);

  const setName = (text: string | undefined) => {
    setDraft(text ?? '');
    const [, domain, service] = /^\s*([a-z_]+)\.([a-z0-9_]+)\s*$/.exec(text ?? '') ?? [];
    if (domain) onChange({ domain, service, ...(data && { data }) });
    else if (!text) onChange(undefined);
  };
  const setData = (text: string) => {
    setJson(null);
    if (text.trim() === '') {
      setIsOdd(false);
      const { data: _gone, ...rest } = value as Action;
      onChange(rest);
      return;
    }
    try {
      const next: unknown = JSON.parse(text);
      const isObject = typeof next === 'object' && next !== null && !Array.isArray(next);
      setIsOdd(!isObject);
      if (isObject) onChange({ ...(value as Action), data: next as Record<string, unknown> });
      else setJson(text);
    } catch {
      setIsOdd(true);
      setJson(text);
    }
  };
  return (
    <FieldSet
      label={label}
      note={
        isOddName && hasLeft
          ? 'Not saved yet. An action has a dot in it, such as cover.toggle.'
          : 'An action as Home Assistant calls it, such as cover.toggle.'
      }
    >
      <span
        className="field__whole"
        onFocus={() => setHasLeft(false)}
        onBlur={() => {
          setHasLeft(true);
          if (!isOddName) setDraft(null);
        }}
      >
        <TextField
          label={label}
          value={draft ?? saved}
          empty={empty}
          isMono={saved !== ''}
          isOdd={isOddName && hasLeft}
          onChange={setName}
        />
      </span>
      {hasData && saved !== '' && (
        <Field label="With this data" note={isOdd ? 'This is not complete JSON yet.' : undefined}>
          {(id) => (
            <textarea
              id={id}
              className="ed-input ed-input--lines mono"
              rows={3}
              spellCheck={false}
              aria-invalid={isOdd || undefined}
              placeholder='{ "position": 50 }'
              value={json ?? (data ? JSON.stringify(data, null, 2) : '')}
              onChange={(e) => setJson(e.target.value)}
              onBlur={(e) => setData(e.target.value)}
            />
          )}
        </Field>
      )}
    </FieldSet>
  );
};
