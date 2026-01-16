import multer from 'multer';
import { Request, Response, NextFunction } from 'express';
import { fileTypeFromBuffer } from 'file-type';

// Extend Express Request
declare global {
  namespace Express {
    interface Request {
      uploadedFiles?: Array<{
        filename: string;
        buffer: Buffer;
        mimeType: string;
        size: number;
      }>;
    }
  }
}

// Memory storage only (no disk writes)
const storage = multer.memoryStorage();

// Multer config - accept all files (loose MIME validation)
const upload = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB
  },
});

// Accept multiple files
const uploadMiddleware = upload.fields([
  { name: 'file', maxCount: 10 },
  { name: 'files', maxCount: 10 },
  { name: 'files[]', maxCount: 10 },
]);

/**
 * Upload middleware with real image validation using buffer detection
 * - Accepts all image input types (loose MIME)
 * - Validates real images using file-type (buffer detection)
 * - Rejects non-image files safely
 */
export const uploadAndValidate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const contentType = req.headers['content-type'];
  if (!contentType?.includes('multipart/form-data')) {
    res.status(400).json({ error: 'Expected multipart/form-data' });
    return;
  }

  uploadMiddleware(req, res, async (err: any) => {
    if (err) {
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }

    const multerFiles = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
    const validatedFiles: Array<{
      filename: string;
      buffer: Buffer;
      mimeType: string;
      size: number;
    }> = [];

    if (!multerFiles || Object.keys(multerFiles).length === 0) {
      res.status(400).json({ error: 'No files uploaded' });
      return;
    }

    // Validate each file is a real image using buffer detection
    for (const fieldName in multerFiles) {
      const fieldFiles = multerFiles[fieldName];
      if (Array.isArray(fieldFiles)) {
        for (const file of fieldFiles) {
          if (!file.buffer || !Buffer.isBuffer(file.buffer)) {
            res.status(400).json({ error: 'File buffer missing' });
            return;
          }

          // Validate real image using file-type (buffer detection)
          try {
            const fileType = await fileTypeFromBuffer(file.buffer);
            
            // Reject non-image files safely
            if (!fileType || !fileType.mime.startsWith('image/')) {
              res.status(400).json({ 
                error: `File "${file.originalname}" is not a valid image` 
              });
              return;
            }

            // STRICT REJECTION: BMP and TGA are NOT supported (stability limitations)
            const detectedFormat = fileType.ext.toLowerCase();
            if (detectedFormat === 'bmp') {
              res.status(400).json({ 
                error: 'BMP images are not supported due to stability limitations. Please upload PNG, JPG, JPEG, WEBP, GIF, or AVIF.'
              });
              return;
            }
            if (detectedFormat === 'tga') {
              res.status(400).json({ 
                error: 'TGA images are not supported. Please convert to PNG or JPG.'
              });
              return;
            }

            validatedFiles.push({
              filename: file.originalname,
              buffer: file.buffer,
              mimeType: fileType.mime,
              size: file.size,
            });
          } catch (error) {
            res.status(400).json({ 
              error: `Failed to validate file "${file.originalname}"` 
            });
            return;
          }
        }
      }
    }

    if (validatedFiles.length === 0) {
      res.status(400).json({ error: 'No valid image files found' });
      return;
    }

    req.uploadedFiles = validatedFiles;
    next();
  });
};
