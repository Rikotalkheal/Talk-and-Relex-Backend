const express = require("express");
const secure = require("../../middlewares/auth/secure");
const coupenController = require("../../controllers/user/coupen/coupen");

const userCoupenRouter = express.Router();

userCoupenRouter.get(
  "/available",
  secure(["user", "listener", "admin"]),
  coupenController.listAvailableCoupens
);

module.exports = userCoupenRouter;

