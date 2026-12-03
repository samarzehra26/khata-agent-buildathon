function adaptNetlifyHandler(netlifyHandler) {
  return async function vercelHandler(req, res) {
    try {
      const event = {
        httpMethod: req.method,
        headers: req.headers || {},
        queryStringParameters: req.query || {},
        body:
          typeof req.body === 'string'
            ? req.body
            : req.body == null
              ? null
              : JSON.stringify(req.body),
        isBase64Encoded: false,
        path: req.url || '/'
      };

      const result = await netlifyHandler(event, {});

      const statusCode = result.statusCode || 200;
      res.status(statusCode);

      for (const [key, value] of Object.entries(result.headers || {})) {
        res.setHeader(key, value);
      }

      if (result.body == null || result.body === '') {
        return res.end();
      }

      return res.send(result.body);
    } catch (error) {
      console.error('Vercel adapter error:', error);
      return res.status(500).json({
        error: 'Internal server error'
      });
    }
  };
}

module.exports = { adaptNetlifyHandler };
