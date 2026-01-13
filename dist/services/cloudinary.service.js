"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.downloadFileAsStream = exports.uploadImage = void 0;
const cloudinary_1 = require("cloudinary");
const streamifier_1 = __importDefault(require("streamifier"));
const https_1 = __importDefault(require("https"));
const http_1 = __importDefault(require("http"));
const url_1 = require("url");
// Configure Cloudinary
cloudinary_1.v2.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});
/**
 * Upload image buffer to Cloudinary with format conversion
 * Uses upload_stream with streamifier for buffer → stream conversion
 */
const uploadImage = (buffer, options) => {
    return new Promise((resolve, reject) => {
        const targetFormat = options.targetFormat.toLowerCase();
        const uploadOptions = {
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
        const cloudinaryStream = cloudinary_1.v2.uploader.upload_stream(uploadOptions, (error, result) => {
            if (resolved)
                return;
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
        });
        cloudinaryStream.on('error', (error) => {
            if (!resolved) {
                resolved = true;
                const errorMessage = error.message || 'Unknown stream error';
                const httpCode = error.http_code || 'N/A';
                console.error(`[Cloudinary] Stream error: ${errorMessage} (HTTP ${httpCode})`);
                reject(new Error(`Cloudinary stream error: ${errorMessage} (HTTP ${httpCode})`));
            }
        });
        // Convert buffer to stream using streamifier (Cloudinary-compatible)
        const inputStream = streamifier_1.default.createReadStream(buffer);
        inputStream.on('error', (error) => {
            if (!resolved) {
                resolved = true;
                reject(error);
            }
        });
        inputStream.pipe(cloudinaryStream);
    });
};
exports.uploadImage = uploadImage;
/**
 * Download file from URL as stream
 */
const downloadFileAsStream = (url) => {
    return new Promise((resolve, reject) => {
        const parsedUrl = (0, url_1.parse)(url);
        const client = parsedUrl.protocol === 'https:' ? https_1.default : http_1.default;
        client.get(url, (response) => {
            if (response.statusCode !== 200) {
                reject(new Error(`Failed to download file: ${response.statusCode}`));
                return;
            }
            resolve(response);
        }).on('error', (error) => {
            reject(error);
        });
    });
};
exports.downloadFileAsStream = downloadFileAsStream;
