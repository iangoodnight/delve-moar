import { zodResolver } from '@hookform/resolvers/zod';
import type { ReactElement, ReactNode } from 'react';
import type {
  DefaultValues,
  FieldValues,
  UseFormReturn,
} from 'react-hook-form';
import { FormProvider, useForm } from 'react-hook-form';
import type { z } from 'zod';

// Generic over the schema's output/input value types (not the schema type):
// inferring those directly keeps zodResolver from widening to FieldValues,
// which its zod-4 overload otherwise does when handed a generic schema.
export type FormMethods<
  TOutput extends FieldValues,
  TInput extends FieldValues,
> = UseFormReturn<TInput, unknown, TOutput>;

interface FormProps<TOutput extends FieldValues, TInput extends FieldValues> {
  // Render-prop exposing the RHF methods. Fields subscribe to their own state
  // via context, so reactive form state is never read here.
  readonly children: (methods: FormMethods<TOutput, TInput>) => ReactNode;
  // a CSS module's class reads as possibly undefined
  readonly className?: string | undefined;
  // read once, when the form mounts
  readonly defaultValues?: DefaultValues<TInput> | undefined;
  readonly id?: string;
  // Receives the schema's parsed (output) values plus the RHF methods, so
  // handlers can map server errors onto fields via methods.setError.
  readonly onSubmit: (
    values: TOutput,
    methods: FormMethods<TOutput, TInput>,
  ) => unknown;
  readonly schema: z.ZodType<TOutput, TInput>;
}

// Thin wrapper that binds react-hook-form to a zod schema and shares the form
// methods through context so FormTextField (and friends) self-wire. Validation
// is client-side UX; the API remains the source of truth. The input/output
// split lets schemas transform (e.g. trim) without losing types: fields
// register against the input shape, onSubmit receives the parsed output.
export function Form<TOutput extends FieldValues, TInput extends FieldValues>({
  children,
  className,
  defaultValues,
  id,
  onSubmit,
  schema,
}: Readonly<FormProps<TOutput, TInput>>): ReactElement {
  const methods = useForm<TInput, unknown, TOutput>({
    resolver: zodResolver(schema),
    ...(defaultValues !== undefined && { defaultValues }),
  });

  return (
    <FormProvider {...methods}>
      <form
        className={className}
        id={id}
        noValidate
        /* eslint-disable-next-line @typescript-eslint/strict-void-return --
           react-hook-form's handleSubmit returns the async handler a form
           takes; react drops its promise, which onSubmit, returning nothing,
           gives no reason to reject */
        onSubmit={methods.handleSubmit((values) => {
          onSubmit(values, methods);
        })}
      >
        {children(methods)}
      </form>
    </FormProvider>
  );
}
