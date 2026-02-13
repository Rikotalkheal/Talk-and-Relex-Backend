// workers/logWorker.js
const { Worker } = require("bullmq");
const Redis = require("ioredis");
const Log = require("../models/log");
require("dotenv").config({ path: "../connections/config.env" });

const redisConnection = new Redis({
  host: "127.0.0.1",
  port: 6379,
  db: process.env.REDIS_DB,
  maxRetriesPerRequest: null,
});

const logWorker = new Worker(
  "logQueue",
  async (job) => {
    const log = job.data;
    await Log.create(log);
  },
  { connection: redisConnection }
);

logWorker.on("completed", (job) => {
  console.log(`✅ Log saved to DB (Job ID: ${job.id})`);
});

logWorker.on("failed", (job, err) => {
  console.error(`❌ Log job failed (Job ID: ${job?.id})`, err);
});
