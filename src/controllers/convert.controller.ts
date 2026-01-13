import { Request, Response } from 'express';
import { uploadImage, downloadFileAsStream } from '../services/cloudinary.service';
import { createZipFromBuffers } from '../utils/zip.util';
import { normalizeOutputFilename } from '../utils/filename.util';

// Supported output formats (exactly 13)
const SUPPORTED_FORMATS = [
  'png', 'jpg', 'jpeg', 'ico', 'psd', 'webp', 
  'eps', 'gif', 'odd', 'tga', 'tiff', 'bmp', 'avif'
] as const;

/**
 * Convert images endpoint
 * POST /api/convert
 * - Single image → JSON response with downloadUrl
 * - Multiple images → ZIP download stream
 */
export const convertImages = async (req: Request, res: Response): Promise<void> => {
  try {
    const files = req.uploadedFiles;
    const targetFormat = (req.body?.targetFormat || req.query?.targetFormat as string)?.toLowerCase();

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
    if (!SUPPORTED_FORMATS.includes(targetFormat as any)) {
      res.status(400).json({ 
        error: `Unsupported format: ${targetFormat}`,
        supportedFormats: SUPPORTED_FORMATS
      });
      return;
    }

    // Single file → direct JSON response
    if (files.length === 1) {
      const file = files[0];
      const outputFilename = normalizeOutputFilename(file.filename, targetFormat);

      try {
        const result = await uploadImage(file.buffer, {
          targetFormat,
          originalFilename: outputFilename,
        });

        res.json({
          success: true,
          downloadUrl: result.secure_url,
          filename: outputFilename,
        });
      } catch (error: any) {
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
      const convertedFiles: Array<{ filename: string; buffer: Buffer }> = [];

      // Convert all files
      for (const file of files) {
        const outputFilename = normalizeOutputFilename(file.filename, targetFormat);
        
        const result = await uploadImage(file.buffer, {
          targetFormat,
          originalFilename: outputFilename,
        });

        // Download converted file to buffer
        const downloadStream = await downloadFileAsStream(result.secure_url);
        const chunks: Buffer[] = [];

        await new Promise<void>((resolve, reject) => {
          downloadStream.on('data', (chunk: Buffer) => chunks.push(chunk));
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
      const zipStream = await createZipFromBuffers(convertedFiles);

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="converted-images.zip"');

      zipStream.pipe(res);
    } catch (error: any) {
      console.error('[ZIP] Error:', error);
      res.status(500).json({ 
        error: 'ZIP conversion failed',
        message: error.message 
      });
    }
  } catch (error: any) {
    console.error('[CONTROLLER] Error:', error);
    if (!res.headersSent) {
      res.status(500).json({ 
        error: 'Internal server error',
        message: error.message 
      });
    }
  }
};
