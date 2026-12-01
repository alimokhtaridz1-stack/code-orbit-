export const PICTURE_NAME: RegExp;
export const MAX_PICTURE_BYTES: number;
/** One message per problem in the pictures folder; an empty list means no problems. */
export function checkImages(dir: string): Promise<string[]>;
