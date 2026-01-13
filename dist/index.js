"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const app_1 = __importDefault(require("./app"));
const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';
app_1.default.listen(PORT, HOST, () => {
    console.log(`[SERVER] Started on ${HOST}:${PORT}`);
});
