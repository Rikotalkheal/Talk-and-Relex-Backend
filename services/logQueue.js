// src/services/logQueue.js
const { Queue } = require("bullmq");
const Redis = require("ioredis");
require("dotenv").config({ path: "../connections/config.env" });

const redisConnection = new Redis({
  host: "127.0.0.1",
  port: 6379,
  db: process.env.REDIS_DB,
  maxRetriesPerRequest: null,
});

const logQueue = new Queue("logQueue", { connection: redisConnection });

module.exports = logQueue;
