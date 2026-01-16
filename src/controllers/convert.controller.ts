import { Request, Response } from 'express';
import { uploadImage, downloadFileAsStream } from '../services/cloudinary.service';
import { createZipFromBuffers } from '../utils/zip.util';
import { normalizeOutputFilename } from '../utils/filename.util';

// Supported output formats (FINAL)
// Real formats: png, jpg, jpeg, webp, gif, avif, ico
// Fake formats (PNG with extension): psd, tga
// EPS output is DISABLED (EPS input still supported)
const SUPPORTED_OUTPUT_FORMATS = [
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'ico', 'psd', 'tga'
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

    // EPS OUTPUT DISABLED: Fast fail with clear error message
    // EPS input is still supported (EPS → JPG, PNG, WEBP, AVIF work)
    if (targetFormat === 'eps') {
      res.status(400).json({
        error: 'EPS export is not supported. Please choose PNG, JPG, or PDF.'
      });
      return;
    }

    // Validation: Unsupported output format
    if (!SUPPORTED_OUTPUT_FORMATS.includes(targetFormat as any)) {
      res.status(400).json({ 
        error: `Unsupported output format: ${targetFormat}`,
        supportedFormats: SUPPORTED_OUTPUT_FORMATS
      });
      return;
    }

    // Single file → direct response (JSON for Cloudinary, binary for local)
    if (files.length === 1) {
      const file = files[0];
      const outputFilename = normalizeOutputFilename(file.filename, targetFormat);

      try {
        const result = await uploadImage(file.buffer, {
          targetFormat,
          originalFilename: outputFilename,
        });

        // Local conversions (ICO, fake formats: PSD/TGA) return buffer directly
        if ('isLocal' in result && result.isLocal) {
          // Return file directly as download (binary response)
          const mimeType = targetFormat === 'ico' ? 'image/x-icon' : 
                          targetFormat === 'psd' ? 'image/vnd.adobe.photoshop' :
                          targetFormat === 'tga' ? 'image/x-tga' :
                          targetFormat === 'png' ? 'image/png' : 
                          'application/octet-stream';
          
          res.setHeader('Content-Type', mimeType);
          res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
          res.send(result.buffer);
          return;
        }

        // Cloudinary conversion: Return JSON with URL (existing behavior)
        // TypeScript: result is UploadResult here (not LocalResult)
        const uploadResult = result as { secure_url: string; public_id: string };
        res.json({
          success: true,
          downloadUrl: uploadResult.secure_url,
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

    // Multiple files → ZIP download with error handling
    try {
      const convertedFiles: Array<{ filename: string; buffer: Buffer }> = [];
      const failedFiles: Array<{ filename: string; reason: string }> = [];

      // Convert all files
      for (const file of files) {
        const outputFilename = normalizeOutputFilename(file.filename, targetFormat);
        
        try {
          const result = await uploadImage(file.buffer, {
            targetFormat,
            originalFilename: outputFilename,
          });

          let fileBuffer: Buffer;

          // Local conversions (ICO, fake formats: PSD/TGA) return buffer directly
          if ('isLocal' in result && result.isLocal) {
            // Use buffer directly (no download needed)
            fileBuffer = result.buffer;
          } else {
            // Cloudinary conversion: Download from URL
            // TypeScript: result is UploadResult here (not LocalResult)
            const uploadResult = result as { secure_url: string; public_id: string };
            const downloadStream = await downloadFileAsStream(uploadResult.secure_url);
            const chunks: Buffer[] = [];

            await new Promise<void>((resolve, reject) => {
              downloadStream.on('data', (chunk: Buffer) => chunks.push(chunk));
              downloadStream.on('end', () => resolve());
              downloadStream.on('error', reject);
            });

            fileBuffer = Buffer.concat(chunks);
          }

          convertedFiles.push({
            filename: outputFilename,
            buffer: fileBuffer,
          });
        } catch (error: any) {
          // Track failed files
          failedFiles.push({
            filename: outputFilename,
            reason: error.message || 'Conversion failed',
          });
          console.error(`[ZIP] Failed to convert ${outputFilename}:`, error.message);
        }
      }

      // If no file succeeded, return JSON error
      if (convertedFiles.length === 0) {
        res.status(500).json({ 
          error: 'All files failed to convert',
          failedFiles: failedFiles.map(f => ({ filename: f.filename, reason: f.reason }))
        });
        return;
      }

      // Add failed.txt if some files failed
      if (failedFiles.length > 0) {
        const failedText = failedFiles
          .map(f => `${f.filename}: ${f.reason}`)
          .join('\n');
        convertedFiles.push({
          filename: 'failed.txt',
          buffer: Buffer.from(failedText, 'utf-8'),
        });
      }

      // Create ZIP from buffers (includes successful files + failed.txt if needed)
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
