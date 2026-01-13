"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.convertImages = void 0;
const cloudinary_service_1 = require("../services/cloudinary.service");
const zip_util_1 = require("../utils/zip.util");
const filename_util_1 = require("../utils/filename.util");
// Supported output formats (exactly 13)
const SUPPORTED_FORMATS = [
    'png', 'jpg', 'jpeg', 'ico', 'psd', 'webp',
    'eps', 'gif', 'odd', 'tga', 'tiff', 'bmp', 'avif'
];
/**
 * Convert images endpoint
 * POST /api/convert
 * - Single image → JSON response with downloadUrl
 * - Multiple images → ZIP download stream
 */
const convertImages = async (req, res) => {
    try {
        const files = req.uploadedFiles;
        const targetFormat = (req.body?.targetFormat || req.query?.targetFormat)?.toLowerCase();
        // Validation: No files
        if (!files || files.length === 0) {
            res.status(400).json({ error: 'No files uploaded' });
            return;
        }
        // Validation: Missing target format
        if (!targetFormat) {
            res.status(400).json({ error: 'targetFormat parameter is required' });
            return;
        }
        // Validation: ODD format not supported
        if (targetFormat === 'odd') {
            res.status(400).json({ error: 'ODD format is not supported for conversion' });
            return;
        }
        // Validation: Unsupported format
        if (!SUPPORTED_FORMATS.includes(targetFormat)) {
            res.status(400).json({
                error: `Unsupported format: ${targetFormat}`,
                supportedFormats: SUPPORTED_FORMATS
            });
            return;
        }
        // Single file → direct JSON response
        if (files.length === 1) {
            const file = files[0];
            const outputFilename = (0, filename_util_1.normalizeOutputFilename)(file.filename, targetFormat);
            try {
                const result = await (0, cloudinary_service_1.uploadImage)(file.buffer, {
                    targetFormat,
                    originalFilename: outputFilename,
                });
                res.json({
                    success: true,
                    downloadUrl: result.secure_url,
                    filename: outputFilename,
                });
            }
            catch (error) {
                console.error('[CONVERT] Error:', error);
                res.status(500).json({
                    error: 'Conversion failed',
                    message: error.message
                });
            }
            return;
        }
        // Multiple files → ZIP download
        try {
            const convertedFiles = [];
            // Convert all files
            for (const file of files) {
                const outputFilename = (0, filename_util_1.normalizeOutputFilename)(file.filename, targetFormat);
                const result = await (0, cloudinary_service_1.uploadImage)(file.buffer, {
                    targetFormat,
                    originalFilename: outputFilename,
                });
                // Download converted file to buffer
                const downloadStream = await (0, cloudinary_service_1.downloadFileAsStream)(result.secure_url);
                const chunks = [];
                await new Promise((resolve, reject) => {
                    downloadStream.on('data', (chunk) => chunks.push(chunk));
                    downloadStream.on('end', () => resolve());
                    downloadStream.on('error', reject);
                });
                const fileBuffer = Buffer.concat(chunks);
                convertedFiles.push({
                    filename: outputFilename,
                    buffer: fileBuffer,
                });
            }
            // Create ZIP from buffers
            const zipStream = await (0, zip_util_1.createZipFromBuffers)(convertedFiles);
            res.setHeader('Content-Type', 'application/zip');
            res.setHeader('Content-Disposition', 'attachment; filename="converted-images.zip"');
            zipStream.pipe(res);
        }
        catch (error) {
            console.error('[ZIP] Error:', error);
            res.status(500).json({
                error: 'ZIP conversion failed',
                message: error.message
            });
        }
    }
    catch (error) {
        console.error('[CONTROLLER] Error:', error);
        if (!res.headersSent) {
            res.status(500).json({
                error: 'Internal server error',
                message: error.message
            });
        }
    }
};
exports.convertImages = convertImages;
