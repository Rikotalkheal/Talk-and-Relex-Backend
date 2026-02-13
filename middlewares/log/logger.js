// src/middlewares/logger.js
const winston = require("winston");
const logQueue = require("../../services/logQueue");

// ✅ Winston instance for console + file logging
const logger = winston.createLogger({
  level: "info",
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: "combined.log" }),
  ],
});

// ✅ Middleware: log all requests
const requestLogger = (req, res, next) => {
  const logData = {
    type: "request",
    message: "Incoming Request",
    method: req.method,
    url: req.originalUrl,
    headers: req.headers,
    body: req.body,
    query_params: req.query,
    ip_address: req.ip,
  };

  logQueue.add("log", logData);
  //logger.info(logData);
  next();
};

// ✅ Global Error Handler
const errorHandler = (err, req, res, next) => {
  const logData = {
    type: "error",
    message: err.message,
    stack: err.stack,
    method: req.method,
    url: req.originalUrl,
    headers: req.headers,
    body: req.body,
    query_params: req.query,
    ip_address: req.ip,
  };

  logQueue.add("log", logData);
  //logger.error(logData);
  res.status(500).json({ message: "Internal Server Error" });
};

// Crash-proof logging for uncaught errors
const logCriticalError = async (err) => {
  const logData = {
    type: "error",
    message: err.message || String(err),
    stack: err.stack,
  };
  logger.error(logData);

  try {
    await logQueue.add("log", logData); // wait for job to be enqueued
  } catch (queueErr) {
    console.error("Failed to enqueue critical log:", queueErr);
  }
};

// ✅ Async Wrapper for Controllers
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

module.exports = {
  logger,
  requestLogger,
  errorHandler,
  asyncHandler,
  logCriticalError,
};
