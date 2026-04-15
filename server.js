import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import https from 'https';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = 3000;

// Proxy Azure Pricing API requests to avoid CORS issues in the browser
app.get('/azure-pricing/*', (req, res) => {
  const azurePath = req.url.replace('/azure-pricing', '');
  const options = {
    hostname: 'prices.azure.com',
    path: azurePath,
    method: 'GET',
    headers: { Accept: 'application/json' },
  };

  const proxyReq = https.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, { 'Content-Type': 'application/json' });
    proxyRes.pipe(res);
  });

  proxyReq.on('error', () => {
    res.status(502).json({ error: 'Failed to reach Azure Pricing API' });
  });

  proxyReq.end();
});

// Serve the Vite production build
app.use(express.static(join(__dirname, 'dist')));

// SPA fallback — serve index.html for all unmatched routes
app.get('*', (_req, res) => {
  res.sendFile(join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Cloud Cost Calculator running on port ${PORT}`);
});
