"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createZipFromBuffers = void 0;
const archiver_1 = __importDefault(require("archiver"));
const stream_1 = require("stream");
const streamifier_1 = __importDefault(require("streamifier"));
/**
 * Create ZIP from buffers and return as stream
 * Uses streamifier for buffer → stream conversion
 */
const createZipFromBuffers = (files) => {
    return new Promise((resolve, reject) => {
        const archive = (0, archiver_1.default)('zip', {
            zlib: { level: 9 },
        });
        const chunks = [];
        archive.on('data', (chunk) => {
            chunks.push(chunk);
        });
        archive.on('end', () => {
            const zipBuffer = Buffer.concat(chunks);
            const zipStream = stream_1.Readable.from(zipBuffer);
            resolve(zipStream);
        });
        archive.on('error', (error) => {
            reject(error);
        });
        // Add all files to ZIP using streamifier
        for (const file of files) {
            const fileStream = streamifier_1.default.createReadStream(file.buffer);
            archive.append(fileStream, { name: file.filename });
        }
        // Finalize archive
        archive.finalize();
    });
};
exports.createZipFromBuffers = createZipFromBuffers;
