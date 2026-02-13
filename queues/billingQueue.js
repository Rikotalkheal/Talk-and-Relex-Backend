const { Queue } = require("bullmq");
const IORedis = require("ioredis");
const dotenv = require("dotenv");
dotenv.config({ path: "./connections/config.env" });
const connection = new IORedis(process.env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

const billingQueue = new Queue("billing", { connection });

module.exports = { billingQueue, connection };
