/**
 * Normalize output filename with target format extension
 * Ensures same output extension for all files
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
  
  // Add target format extension (lowercase)
  return `${baseName}.${targetFormat.toLowerCase()}`;
};
