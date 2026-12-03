/**
 * Health check endpoint for testing Netlify Functions connectivity.
 */
exports.handler = async (event, context) => {
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      status: 'ok',
      message: 'Khata Agent backend functions are operational.',
      timestamp: new Date().toISOString()
    })
  };
};
