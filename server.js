const express = require("express");
const http = require("http");
const morgan = require("morgan");
const cors = require("cors");
const dotenv = require("dotenv");
const routers = require("./routes/main/mainRoute");
const { sequelize } = require("./connections/connection");
const {
  requestLogger,
  errorHandler,
  asyncHandler,                 
  logCriticalError,
} = require("./middlewares/log/logger");
const schedule = require("node-schedule");
const socketService = require("./services/socketService");
const {
  calculateDailyActiveTime,
  deleteOldInactiveUsers,
  archiveStories,
  deleteStories,
  salaries,
  activeUsersOnly,
  deleteOldOfflineNotifications,
} = require("./helpers/job");
const moment = require("moment-timezone");

process.on("unhandledRejection", async (reason) => {
  console.error("Unhandled Rejection:", reason);
  await logCriticalError(reason); // ensures log is added to BullMQ
});

process.on("uncaughtException", async (err) => {
  console.error("Uncaught Exception:", err);
  await logCriticalError(err);
  process.exit(1); // optional
});

Date.prototype.toJSON = function () {
  return moment(this).tz("Asia/Kolkata").format("YYYY-MM-DD HH:mm:ss");
};

dotenv.config({ path: "./connections/config.env" });

const app = express();

const port = process.env.PORT || 3000;
const server = http.createServer(app);

socketService.initSocket(server);
app.set("etag", false);
app.use((req, res, next) => {
  res.removeHeader("Last-Modified");
  next();
});
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

app.use(express.json({ limit: "50mb" }));
app.use(requestLogger); // log all requests
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.use(cors());

app.use("/api/v2", routers);

app.get("/", (req, res) => {
  res.send("Hello from backend side");
});

// Global error handler (last middleware)
app.use(errorHandler);

sequelize
  .sync()
  .then(() => {
    server.listen(port, () => {
      console.log(`Server listening on http://localhost:${port}`);
    });
  })
  .catch((err) => console.error("Error synchronizing models:", err));

// schedule.scheduleJob("* * * * * *", () => {
//   activeUsersOnly();
// });

schedule.scheduleJob("31 18 * * *", () => {
  deleteOldInactiveUsers();
  calculateDailyActiveTime();
});
// Archive stories after 24 hours - runs every 10 minutes
let isArchivingStories = false;

schedule.scheduleJob("*/10 * * * *", async () => {
  if (isArchivingStories) return;
  isArchivingStories = true;
  try {
    await archiveStories();
  } finally {
    isArchivingStories = false;
  }
});


schedule.scheduleJob("1 0 0 26 * *", () => {
  salaries();
});

// Delete offline notifications older than 24 hours at 5 AM daily
schedule.scheduleJob("0 5 * * *", async () => {
  await deleteOldOfflineNotifications();
});

require("./helpers/cleanupLogs");
