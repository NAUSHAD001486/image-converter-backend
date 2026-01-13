import archiver from 'archiver';
import { Readable } from 'stream';
import streamifier from 'streamifier';

interface ZipFile {
  filename: string;
  buffer: Buffer;
}

/**
 * Create ZIP from buffers and return as stream
 * Uses streamifier for buffer → stream conversion
 */
export const createZipFromBuffers = (
  files: ZipFile[]
): Promise<Readable> => {
  return new Promise((resolve, reject) => {
    const archive = archiver('zip', {
      zlib: { level: 9 },
    });

    const chunks: Buffer[] = [];

    archive.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });

    archive.on('end', () => {
      const zipBuffer = Buffer.concat(chunks);
      const zipStream = Readable.from(zipBuffer);
      resolve(zipStream);
    });

    archive.on('error', (error) => {
      reject(error);
    });

    // Add all files to ZIP using streamifier
    for (const file of files) {
      const fileStream = streamifier.createReadStream(file.buffer);
      archive.append(fileStream, { name: file.filename });
    }

    // Finalize archive
    archive.finalize();
  });
};
