/** A value as SQL text, for the records a migration adds. Only for words written in this repository: anything from outside is bound. */
export const sql = (value: string): string => `'${value.replaceAll("'", "''")}'`;
