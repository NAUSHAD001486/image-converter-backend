import { v2 as cloudinary } from 'cloudinary';
import streamifier from 'streamifier';
import { Readable } from 'stream';
import https from 'https';
import http from 'http';
import { parse as parseUrl } from 'url';
import sharp from 'sharp';
import { fileTypeFromBuffer } from 'file-type';
import toIco from 'to-ico';

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

interface UploadOptions {
  targetFormat: string;
  originalFilename?: string;
}

interface UploadResult {
  secure_url: string;
  public_id: string;
}

interface LocalResult {
  buffer: Buffer;
  isLocal: true;
}

type ConversionResult = UploadResult | LocalResult;

/**
 * Check if input is heavy raster format (TGA, TIFF only - BMP is rejected earlier)
 * NOTE: BMP is NOT handled here - it's rejected in middleware
 */
function isHeavyRaster(format: string): boolean {
  const heavyFormats = ['tiff', 'tif', 'tga'];
  return heavyFormats.includes(format.toLowerCase());
}

/**
 * LOCAL PNG CONVERSION: Heavy raster (TGA/TIFF) → PNG (NO Cloudinary)
 * NOTE: BMP is rejected in middleware, never reaches here
 */
async function convertHeavyRasterToPNG(buffer: Buffer): Promise<Buffer> {
  try {
    const pngBuffer = await sharp(buffer, { failOnError: false })
      .resize(4096, 4096, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: { r: 255, g: 255, b: 255 } }) // White background
      .removeAlpha()
      .png()
      .toBuffer();

    return pngBuffer;
  } catch (error: any) {
    throw new Error(`Local PNG conversion failed: ${error.message}`);
  }
}

/**
 * NORMALIZE FOR CLOUDINARY: Heavy raster (TGA/TIFF) → normalize locally, then upload
 * NOTE: BMP is rejected in middleware, never reaches here
 */
async function normalizeHeavyRasterForCloudinary(buffer: Buffer): Promise<Buffer> {
  try {
    // Normalize: resize, flatten, remove alpha, convert to JPEG
    const normalized = await sharp(buffer, { failOnError: false })
      .resize(4096, 4096, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: { r: 255, g: 255, b: 255 } }) // White background
      .removeAlpha()
      .jpeg({ quality: 85 })
      .toBuffer();

    return normalized;
  } catch (error: any) {
    console.error('[Normalize] Failed to normalize heavy raster:', error.message);
    return buffer; // Return original on error
  }
}

/**
 * REAL ICO GENERATION: Generate 256x256 ICO locally (REAL .ico binary)
 * Single size ONLY: 256x256, deterministic, zero HTTP 499
 */
async function generateICO(buffer: Buffer): Promise<Buffer> {
  try {
    // Step 1: Generate 256x256 PNG
    const pngBuffer = await sharp(buffer, { failOnError: false })
      .resize(256, 256, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 }, // Transparent background
      })
      .flatten({ background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .removeAlpha()
      .png()
      .toBuffer();

    // Step 2: Convert PNG to REAL ICO format using to-ico
    // Single size only: 256x256
    const icoUint8Array = await toIco([pngBuffer], {
      sizes: [256]
    });

    // Convert Uint8Array to Buffer (REAL .ico binary format)
    return Buffer.from(icoUint8Array);
  } catch (error: any) {
    throw new Error(`ICO generation failed: ${error.message}`);
  }
}

/**
 * FAKE FORMAT GENERATION: Convert to PNG locally, return with fake extension
 * Formats: PSD, EPS, TGA
 * Behavior: Convert input to PNG locally, return PNG buffer with correct extension
 * No metadata, no layers, no vector data - just stable PNG download
 */
async function generateFakeFormat(buffer: Buffer): Promise<Buffer> {
  try {
    // Convert input image to PNG locally using sharp
    // Simple, stable conversion - no complex processing
    const pngBuffer = await sharp(buffer, { failOnError: false })
      .png()
      .toBuffer();

    return pngBuffer;
  } catch (error: any) {
    throw new Error(`Fake format conversion failed: ${error.message}`);
  }
}

/**
 * Convert image - handles local conversions and Cloudinary uploads
 * Returns either LocalResult (buffer) or UploadResult (URL)
 * Rule 1: Heavy raster → PNG: Local conversion, NO Cloudinary
 * Rule 2: Heavy raster → jpg/webp: Normalize locally, THEN Cloudinary
 * Rule 3: ICO: Generate REAL ICO locally, NO Cloudinary
 * Rule 5: JPEG → JPEG: Skip normalization, upload directly
 */
export const uploadImage = async (
  buffer: Buffer,
  options: UploadOptions,
  retryCount: number = 0
): Promise<ConversionResult> => {
  const targetFormat = options.targetFormat.toLowerCase();
  
  // EPS is now handled at controller level - removed from here
  // This ensures EPS never passes through uploadImage() JSON flow
  
  // Detect input format
  const fileType = await fileTypeFromBuffer(buffer);
  const inputFormat = fileType?.ext.toLowerCase() || '';
  const isHeavyInput = isHeavyRaster(inputFormat);
  
  // ICO handling - generate REAL ICO locally, NO Cloudinary
  if (targetFormat === 'ico') {
    try {
      const icoBuffer = await generateICO(buffer);
      // Return local ICO buffer (REAL .ico binary, not PNG)
      return {
        buffer: icoBuffer,
        isLocal: true
      };
    } catch (error: any) {
      // Clear error message for ICO failures
      throw new Error('ICO conversion failed. Please upload a PNG, JPG, JPEG, or WEBP image.');
    }
  }

  // Fake format handling (PSD, TGA) - convert to PNG locally, NO Cloudinary
  // PSD behavior unchanged (keep existing)
  const fakeFormats = ['psd', 'tga'];
  if (fakeFormats.includes(targetFormat)) {
    try {
      const pngBuffer = await generateFakeFormat(buffer);
      // Return PNG buffer with fake extension (PSD/TGA)
      // Filename extension will be set correctly by controller
      return {
        buffer: pngBuffer,
        isLocal: true
      };
    } catch (error: any) {
      throw new Error(`Failed to convert to ${targetFormat.toUpperCase()}: ${error.message}`);
    }
  }
  
  // Rule 1: Heavy raster → PNG: Convert locally, NO Cloudinary
  if (isHeavyInput && targetFormat === 'png') {
    try {
      const pngBuffer = await convertHeavyRasterToPNG(buffer);
      // Return local PNG buffer (NO Cloudinary)
      return {
        buffer: pngBuffer,
        isLocal: true
      };
    } catch (error: any) {
      throw new Error(`Local PNG conversion failed: ${error.message}`);
    }
  }
  
  // Rule 5: JPEG → JPEG: Skip normalization, upload directly
  const isJpegInput = inputFormat === 'jpg' || inputFormat === 'jpeg';
  const isJpegTarget = targetFormat === 'jpg' || targetFormat === 'jpeg';
  const shouldSkipNormalization = isJpegInput && isJpegTarget;
  
  // Rule 2: Heavy raster → jpg/webp: Normalize locally, THEN upload to Cloudinary
  let processedBuffer = buffer;
  if (isHeavyInput && !shouldSkipNormalization) {
    processedBuffer = await normalizeHeavyRasterForCloudinary(buffer);
  }
  
  // Upload to Cloudinary (for non-local conversions)
  return uploadToCloudinary(processedBuffer, options, retryCount);
};

/**
 * Upload buffer to Cloudinary with format conversion
 * Exported for controller-level EPS handling
 */
export async function uploadToCloudinaryDirect(
  buffer: Buffer,
  targetFormat: string,
  retryCount: number = 0
): Promise<{ secure_url: string; public_id: string }> {
  return uploadToCloudinary(buffer, {
    targetFormat,
  }, retryCount);
}

/**
 * Internal helper: Upload buffer to Cloudinary with format conversion
 * Separated from uploadImage to handle ICO case separately
 */
async function uploadToCloudinary(
  buffer: Buffer,
  options: UploadOptions,
  retryCount: number = 0
): Promise<UploadResult> {
  const targetFormat = options.targetFormat.toLowerCase();

  return new Promise((resolve, reject) => {
    const uploadOptions: any = {
      resource_type: 'image',
      format: targetFormat,
      eager_async: false,
    };

    // JPEG vs JPG: Force exact format match
    if (targetFormat === 'jpeg') {
      uploadOptions.format = 'jpeg';
    } else if (targetFormat === 'jpg') {
      uploadOptions.format = 'jpg';
    } else if (targetFormat === 'pdf') {
      // EPS uses PDF internally (FreeConvert-style)
      uploadOptions.format = 'pdf';
    }

    // Set filename if provided (ICO case handled separately above)
    if (options.originalFilename) {
      uploadOptions.use_filename = true;
      uploadOptions.unique_filename = false;
      uploadOptions.filename_override = options.originalFilename;
    }

    // Quality settings for raster formats
    // Rule 3: All output formats must work: png, jpg, jpeg, webp, gif, bmp, tiff, avif
    const rasterFormats = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tiff', 'gif', 'tga', 'psd', 'avif'];
    if (rasterFormats.includes(targetFormat)) {
      uploadOptions.quality = 'auto';
    }

    let resolved = false;

    // Use upload_stream (Cloudinary streaming API)
    const cloudinaryStream = cloudinary.uploader.upload_stream(
      uploadOptions,
      (error: any, result: any) => {
        if (resolved) return;

        if (error) {
          const errorMessage = error.message || 'Unknown Cloudinary error';
          const httpCode = error.http_code || 0;
          
          // Safe retry: only for HTTP 502, 499, 5xx errors (max 1 retry)
          const isRetryableError = httpCode === 502 || httpCode === 499 || (httpCode >= 500 && httpCode < 600);
          const shouldRetry = isRetryableError && retryCount === 0;
          
          if (shouldRetry) {
            console.log(`[Cloudinary] Retrying upload (attempt ${retryCount + 1}) due to HTTP ${httpCode}`);
            resolved = true;
            // Retry once with same processed buffer (no re-normalization needed)
            uploadToCloudinary(buffer, options, retryCount + 1)
              .then(resolve)
              .catch(reject);
            return;
          }

          // Don't retry on invalid image/unsupported format errors (including ICO/EPS suitability)
          console.error(`[Cloudinary] Upload failed: ${errorMessage} (HTTP ${httpCode})`);
          
          // Error handling (ICO case handled in uploadImage, not here)
          reject(new Error(`Cloudinary upload failed: ${errorMessage} (HTTP ${httpCode})`));
          return;
        }

        if (!result || !result.secure_url || !result.public_id) {
          reject(new Error('Cloudinary upload failed: invalid response'));
          return;
        }

        resolved = true;
        
        // Ensure URL has correct extension for JPEG/JPG/PDF
        let finalUrl = result.secure_url;
        if (targetFormat === 'jpeg' && !finalUrl.endsWith('.jpeg')) {
          // Replace extension if needed
          finalUrl = finalUrl.replace(/\.(jpg|jpeg)$/i, '.jpeg');
        } else if (targetFormat === 'jpg' && !finalUrl.endsWith('.jpg')) {
          // Replace extension if needed
          finalUrl = finalUrl.replace(/\.(jpg|jpeg)$/i, '.jpg');
        } else if (targetFormat === 'pdf') {
          // PDF format (used internally for EPS) - keep .pdf extension in URL
          // Controller will handle .eps filename
        }
        
        resolve({
          secure_url: finalUrl,
          public_id: result.public_id,
        });
      }
    );

    cloudinaryStream.on('error', (error: any) => {
      if (!resolved) {
        resolved = true;
        const errorMessage = error.message || 'Unknown stream error';
        const httpCode = error.http_code || 0;
        
        // Safe retry: only for HTTP 502, 499, 5xx errors (max 1 retry)
        const isRetryableError = httpCode === 502 || httpCode === 499 || (httpCode >= 500 && httpCode < 600);
        const shouldRetry = isRetryableError && retryCount === 0;
        
        if (shouldRetry) {
          console.log(`[Cloudinary] Retrying upload (attempt ${retryCount + 1}) due to stream error HTTP ${httpCode}`);
          uploadToCloudinary(buffer, options, retryCount + 1)
            .then(resolve)
            .catch(reject);
          return;
        }
        
        console.error(`[Cloudinary] Stream error: ${errorMessage} (HTTP ${httpCode})`);
        reject(new Error(`Cloudinary stream error: ${errorMessage} (HTTP ${httpCode})`));
      }
    });

    // Convert buffer to stream using streamifier (Cloudinary-compatible)
    const inputStream = streamifier.createReadStream(buffer);
    
    inputStream.on('error', (error: Error) => {
      if (!resolved) {
        resolved = true;
        reject(error);
      }
    });

    inputStream.pipe(cloudinaryStream);
  });
};

/**
 * Download file from URL as stream
 */
export const downloadFileAsStream = (url: string): Promise<Readable> => {
  return new Promise((resolve, reject) => {
    const parsedUrl = parseUrl(url);
    const client = parsedUrl.protocol === 'https:' ? https : http;

    client.get(url, (response: any) => {
      if (response.statusCode !== 200) {
        reject(new Error(`Failed to download file: ${response.statusCode}`));
        return;
      }

      resolve(response);
    }).on('error', (error: Error) => {
      reject(error);
    });
  });
};
