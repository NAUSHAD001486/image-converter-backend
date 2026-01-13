import { Router } from 'express';
import { convertImages } from '../controllers/convert.controller';
import { uploadAndValidate } from '../middlewares/upload.middleware';

const router = Router();

router.post('/convert', uploadAndValidate, convertImages);

export default router;
