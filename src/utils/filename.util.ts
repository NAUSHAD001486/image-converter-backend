/**
 * Normalize output filename with target format extension
 * Ensures same output extension for all files
 * CRITICAL: Respects exact extension (jpeg vs jpg)
 */
export const normalizeOutputFilename = (
  originalFilename: string,
  targetFormat: string
): string => {
  // Remove existing extension
  const lastDotIndex = originalFilename.lastIndexOf('.');
  const baseName = lastDotIndex > 0 
    ? originalFilename.substring(0, lastDotIndex)
    : originalFilename;
  
  // CRITICAL: Use exact targetFormat (preserve jpeg vs jpg)
  // Lowercase only if not jpeg/jpg
  const extension = (targetFormat === 'jpeg' || targetFormat === 'jpg') 
    ? targetFormat.toLowerCase() 
    : targetFormat.toLowerCase();
  
  return `${baseName}.${extension}`;
};
