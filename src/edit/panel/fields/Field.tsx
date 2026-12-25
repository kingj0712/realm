import { useId, type FC, type ReactNode } from 'react';

interface FieldProps {
  label: string;
  note?: string;
  // It shares its line with another one, where there is a line to share.
  isHalf?: boolean;
  // The control gets the id of the label's target.
  children: (id: string) => ReactNode;
}

// A label over a control, and one line under it where the label cannot say it.
export const Field: FC<FieldProps> = ({ label, note, isHalf, children }) => {
  const id = useId();
  return (
    <div className={isHalf ? 'field field--half' : 'field'}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {children(id)}
      {note && <p className="field__note">{note}</p>}
    </div>
  );
};

// The same for something that is several controls.
export const FieldSet: FC<{ label: string; note?: string; children: ReactNode }> = ({
  label,
  note,
  children,
}) => (
  <fieldset className="field">
    <legend className="field__label">{label}</legend>
    {children}
    {note && <p className="field__note">{note}</p>}
  </fieldset>
);
