const { route } = require('../backend/router');

module.exports = async(req, res) => {
    try {
        const url = new URL(req.url, `http://${req.headers.host}`);
        const path = url.pathname.replace(/^\/api\/?/, '');
        const segments = path ? path.split('/').filter(Boolean) : [];

        const r = await route(req.method, segments, req.body || {});
        res.status(r.status).json(r.body);
    } catch (error) {
        console.error("Vercel API Error:", error);
        res.status(500).json({ error: 'Server Error', message: error.message });
    }
};
