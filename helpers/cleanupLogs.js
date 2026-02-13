// src/helpers/cleanupLogs.js
const schedule = require("node-schedule");
const { Op } = require("sequelize");
const Log = require("../models/log");

schedule.scheduleJob("0 3 * * *", async () => {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const deleted = await Log.destroy({
    where: { created_at: { [Op.lt]: cutoff } },
  });
  console.log(`🧹 Deleted ${deleted} old logs`);
});
