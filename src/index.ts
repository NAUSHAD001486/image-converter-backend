import 'dotenv/config';
import app from './app';

const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';

app.listen(PORT, HOST, () => {
  console.log(`[SERVER] Started on ${HOST}:${PORT}`);
});
