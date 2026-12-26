/** Whether two names are the same to a person who reads them. Pure. */

/** Characters that take no room or can't be seen. */
export const UNSEEN = /[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu;

/** A name as people tell it from another: however it is typed, and without what can't be seen. */
export const nameKey = (name: string): string => name.normalize("NFKC").replace(UNSEEN, "").replace(/\s+/g, " ").trim().toLowerCase();
