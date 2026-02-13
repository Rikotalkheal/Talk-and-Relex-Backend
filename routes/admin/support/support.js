const express = require("express");
const supportController = require("../../../controllers/admin/support/support");
const secure = require("../../../middlewares/auth/secure");
const supportControllerRouter = express.Router();

supportControllerRouter.post("/category",secure(["user","listener","admin"]), supportController.category);
supportControllerRouter.get("/category-data",secure(["user","listener","admin"]), supportController.categoryData);
supportControllerRouter.post("/content",secure(["user","listener","admin"]), supportController.content);
supportControllerRouter.get(
  "/content-by-category/:id",secure(["user","listener","admin"]),
  supportController.contentDataByCategory
);

module.exports = supportControllerRouter;
