/** Use deterministic ordering and advance by rows received even if the server caps pages. */
export async function fetchPages<T>(
  read: (start: number, end: number) => PromiseLike<{
    data: T[] | null;
    error: unknown;
    count: number | null;
  }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error, count } = await read(rows.length, rows.length + 999);
    if (error) throw error;
    if (!data?.length) {
      if (count != null && rows.length < count) throw new Error('Incomplete transaction data');
      return rows;
    }
    rows.push(...data);
    if (count != null && rows.length >= count) return rows;
  }
}
