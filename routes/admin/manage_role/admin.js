const express = require("express");
const adminController = require("../../../controllers/admin/admin");
const secure = require("../../../middlewares/auth/secure");
const adminRouter = express.Router();

adminRouter.post("/register", adminController.register);
adminRouter.post("/login", adminController.login);
adminRouter.post("/logout", adminController.logout);
adminRouter.post("/reset-password", adminController.resetAdminPassword);
adminRouter.post("/update-charge", adminController.updateChargeRatio);
adminRouter.get("/get-login-detail", adminController.getLoginDetail);
adminRouter.get("/dashboard", adminController.dashboard);
adminRouter.get("/graph", adminController.graph);
module.exports = adminRouter;
