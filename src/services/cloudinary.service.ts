import { v2 as cloudinary } from 'cloudinary';
import streamifier from 'streamifier';
import { Readable } from 'stream';
import https from 'https';
import http from 'http';
import { parse as parseUrl } from 'url';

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

/**
 * Upload image buffer to Cloudinary with format conversion
 * Uses upload_stream with streamifier for buffer → stream conversion
 */
export const uploadImage = (
  buffer: Buffer,
  options: UploadOptions
): Promise<UploadResult> => {
  return new Promise((resolve, reject) => {
    const targetFormat = options.targetFormat.toLowerCase();

    const uploadOptions: any = {
      resource_type: 'image',
      format: targetFormat,
      eager_async: false,
    };

    if (options.originalFilename) {
      uploadOptions.use_filename = true;
      uploadOptions.unique_filename = false;
      uploadOptions.filename_override = options.originalFilename;
    }

    // Quality settings for raster formats
    const rasterFormats = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tiff', 'gif', 'ico', 'tga', 'psd', 'avif'];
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
          const httpCode = error.http_code || 'N/A';
          console.error(`[Cloudinary] Upload failed: ${errorMessage} (HTTP ${httpCode})`);
          reject(new Error(`Cloudinary upload failed: ${errorMessage} (HTTP ${httpCode})`));
          return;
        }

        if (!result || !result.secure_url || !result.public_id) {
          reject(new Error('Cloudinary upload failed: invalid response'));
          return;
        }

        resolved = true;
        resolve({
          secure_url: result.secure_url,
          public_id: result.public_id,
        });
      }
    );

    cloudinaryStream.on('error', (error: any) => {
      if (!resolved) {
        resolved = true;
        const errorMessage = error.message || 'Unknown stream error';
        const httpCode = error.http_code || 'N/A';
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
