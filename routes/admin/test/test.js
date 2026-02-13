const express = require("express");
const testController = require("../../../controllers/admin/test/test");
const secure = require("../../../middlewares/auth/secure");
const multer = require("multer");
const testControllerRouter = express.Router();
const storage = multer.memoryStorage();

testControllerRouter.get("/generate-token", testController.generateToken);

testControllerRouter.post("/inbox", testController.getInbox);

module.exports = testControllerRouter;
