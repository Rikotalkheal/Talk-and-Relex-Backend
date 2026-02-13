const express = require("express");
const settingController = require("../../../controllers/admin/setting/setting");
const secure = require("../../../middlewares/auth/secure");
const settingControllerRouter = express.Router();

settingControllerRouter.post("/add-versions",secure(["user","listener","admin"]), settingController.addVersions);
settingControllerRouter.post("/check-versions", settingController.versionsData);
settingControllerRouter.post("/send-version-update-notification",  settingController.sendVersionUpdateNotification);
//secure(["admin"]),
module.exports = settingControllerRouter;
