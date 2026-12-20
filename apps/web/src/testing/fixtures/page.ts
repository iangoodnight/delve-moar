// the API's list envelope around one page that holds every item
export function demoPage<T>(data: readonly T[]) {
  return {
    data: [...data],
    metadata: {
      links: { next: null, prev: null },
      resultset: { count: data.length, limit: 100, offset: 0 },
    },
  };
}
