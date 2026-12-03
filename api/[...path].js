const { adaptNetlifyHandler } = require("../vercel/adapter");

const handlers = {
  health: require("../netlify/functions/health").handler,
  customers: require("../netlify/functions/customers").handler,
  customer: require("../netlify/functions/customer").handler,
  transactions: require("../netlify/functions/transactions").handler,
  "parse-command": require("../netlify/functions/parse-command").handler
};

module.exports = async function (req, res) {
  const pathValue = req.query && req.query.path;
  const route = Array.isArray(pathValue)
    ? pathValue[pathValue.length - 1]
    : typeof pathValue === "string"
      ? pathValue.split("/").filter(Boolean).pop()
      : (req.url || "").split("?")[0].split("/").filter(Boolean).pop();

  const handler = handlers[route];

  if (!handler) {
    return res.status(404).json({ error: "API endpoint not found" });
  }

  return adaptNetlifyHandler(handler)(req, res);
};
