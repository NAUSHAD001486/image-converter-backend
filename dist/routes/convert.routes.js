"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const convert_controller_1 = require("../controllers/convert.controller");
const upload_middleware_1 = require("../middlewares/upload.middleware");
const router = (0, express_1.Router)();
router.post('/convert', upload_middleware_1.uploadAndValidate, convert_controller_1.convertImages);
exports.default = router;
