// server.js — للتشغيل المحلي فقط
require('dotenv').config();

const express = require('express');
const path = require('path');
const { route } = require('./backend/router');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'frontend')));

app.all(/^\/api\/(.*)$/, async(req, res) => {
    const segments = req.params[0].split('/').filter(Boolean);
    const r = await route(req.method, segments, req.body || {});
    res.status(r.status).json(r.body);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`\n✅ دفتر حساب الجبنة (v2) شغال محليًا على: http://localhost:${PORT}\n`);
});
