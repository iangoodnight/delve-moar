import type { ComponentPropsWithoutRef, ReactElement, ReactNode } from 'react';
import { useController, useFormContext } from 'react-hook-form';

import { TextArea } from './text-area';

interface FormTextAreaProps extends Omit<
  ComponentPropsWithoutRef<typeof TextArea>,
  'defaultValue' | 'error' | 'name' | 'ref' | 'value'
> {
  readonly label: ReactNode;
  readonly name: string;
}

// react-hook-form-bound textarea. Subscribing to field state here (rather than
// reading formState in the parent render-prop) keeps it reactive under the
// React Compiler, matching FormTextField.
export function FormTextArea({
  label,
  name,
  ...props
}: Readonly<FormTextAreaProps>): ReactElement {
  const { control } = useFormContext();
  const { field, fieldState } = useController({
    control,
    defaultValue: '',
    name,
  });

  return (
    <TextArea
      label={label}
      {...props}
      {...field}
      error={fieldState.error?.message}
      value={typeof field.value === 'string' ? field.value : ''}
    />
  );
}
