/*
 * A utility function to conditionally join class names together.
 *
 * Supports strings, arrays, and objects. For objects, the keys are class names
 * and the values are booleans indicating whether to include the class name.
 *
 * @example
 * // This would return 'btn btn-primary active disabled' if isDisabled is true,
 * classNames('btn', ['btn-primary', 'active'], { disabled: isDisabled })
 * // and 'btn btn-primary active' if isDisabled is false.
 * */
export function classNames(...args: readonly unknown[]): string {
  return args
    .flatMap((argument) => {
      if (!argument) return [];
      if (typeof argument === 'string') return argument;
      if (Array.isArray(argument)) {
        const items: unknown[] = argument;
        return classNames(...items);
      }
      return typeof argument === 'object'
        ? Object.entries(argument)
            .filter(([, value]) => value)
            .map(([key]) => key)
        : [];
    })
    .join(' ');
}
