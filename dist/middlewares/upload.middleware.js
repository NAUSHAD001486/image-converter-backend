"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadAndValidate = void 0;
const multer_1 = __importDefault(require("multer"));
const file_type_1 = require("file-type");
// Memory storage only (no disk writes)
const storage = multer_1.default.memoryStorage();
// Multer config - accept all files (loose MIME validation)
const upload = (0, multer_1.default)({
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
const uploadAndValidate = async (req, res, next) => {
    const contentType = req.headers['content-type'];
    if (!contentType?.includes('multipart/form-data')) {
        res.status(400).json({ error: 'Expected multipart/form-data' });
        return;
    }
    uploadMiddleware(req, res, async (err) => {
        if (err) {
            res.status(400).json({ error: `Upload error: ${err.message}` });
            return;
        }
        const multerFiles = req.files;
        const validatedFiles = [];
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
                        const fileType = await (0, file_type_1.fileTypeFromBuffer)(file.buffer);
                        // Reject non-image files safely
                        if (!fileType || !fileType.mime.startsWith('image/')) {
                            res.status(400).json({
                                error: `File "${file.originalname}" is not a valid image`
                            });
                            return;
                        }
                        validatedFiles.push({
                            filename: file.originalname,
                            buffer: file.buffer,
                            mimeType: fileType.mime,
                            size: file.size,
                        });
                    }
                    catch (error) {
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
exports.uploadAndValidate = uploadAndValidate;
