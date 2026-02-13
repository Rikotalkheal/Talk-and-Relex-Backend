const express = require("express");
const notification = require("../../controllers/user/notification/notification");
const secure = require("../../middlewares/auth/secure");
const notificationControllerRouter = express.Router();

notificationControllerRouter.post("/notification",secure(["user", "listener", "admin"]), notification.sendNotification);
notificationControllerRouter.get("/notifications-list/:id",secure(["user", "listener", "admin"]), notification.notifications);
notificationControllerRouter.post("/read-notifications",secure(["user", "listener", "admin"]), notification.readAllNotifications);
module.exports = notificationControllerRouter;
