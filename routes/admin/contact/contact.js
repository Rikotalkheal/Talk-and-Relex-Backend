const express = require("express");
const contactController = require("../../../controllers/admin/contact/contact");
const secure = require("../../../middlewares/auth/secure");
const contactControllerRouter = express.Router();

contactControllerRouter.post("/category",secure(["user","listener","admin"]), contactController.category);
contactControllerRouter.get("/category-data",secure(["user","listener","admin"]), contactController.categoryData);
contactControllerRouter.post("/content",secure(["user","listener","admin"]), contactController.content);
contactControllerRouter.get(
  "/content-by-category/:id",secure(["user","listener","admin"]),
  contactController.contentDataByCategory
);

module.exports = contactControllerRouter;
