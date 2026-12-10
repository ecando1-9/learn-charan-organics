export function makeSavedPdfKey(courseSlug: string, pdfId: string): string {
  return `${courseSlug}::${pdfId}`;
}
