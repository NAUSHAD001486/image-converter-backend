"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeOutputFilename = void 0;
/**
 * Normalize output filename with target format extension
 * Ensures same output extension for all files
 */
const normalizeOutputFilename = (originalFilename, targetFormat) => {
    // Remove existing extension
    const lastDotIndex = originalFilename.lastIndexOf('.');
    const baseName = lastDotIndex > 0
        ? originalFilename.substring(0, lastDotIndex)
        : originalFilename;
    // Add target format extension (lowercase)
    return `${baseName}.${targetFormat.toLowerCase()}`;
};
exports.normalizeOutputFilename = normalizeOutputFilename;
