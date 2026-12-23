import { TextArea as RadixTextArea } from '@radix-ui/themes';
import type {
  ComponentPropsWithoutRef,
  ReactElement,
  ReactNode,
  Ref,
} from 'react';

import { FieldWrapper } from './field-wrapper';

interface TextAreaProps extends Omit<
  ComponentPropsWithoutRef<typeof RadixTextArea>,
  'id'
> {
  readonly error?: string | undefined;
  readonly helpText?: ReactNode;
  readonly id?: string | undefined;
  readonly label: ReactNode;
  // React 19 passes ref as a plain prop; spread RHF register()/field onto this.
  readonly ref?: Ref<HTMLTextAreaElement>;
}

export function TextArea({
  error,
  helpText,
  id,
  label,
  ref,
  ...props
}: Readonly<TextAreaProps>): ReactElement {
  return (
    <FieldWrapper error={error} helpText={helpText} id={id} label={label}>
      {({ describedBy, id: fieldId, invalid }) => (
        <RadixTextArea
          aria-describedby={describedBy}
          aria-invalid={invalid ? true : undefined}
          id={fieldId}
          ref={ref}
          {...props}
        />
      )}
    </FieldWrapper>
  );
}
