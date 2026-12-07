declare module 'virtual:pdfjs-cmaps' {
  /** CMap name (e.g. "UniGB-UCS2-H") → base64 of the .bcmap file. */
  const cmaps: Record<string, string>;
  export default cmaps;
}
