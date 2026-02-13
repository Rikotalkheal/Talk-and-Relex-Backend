const express = require("express");
const bannerController = require("../../../controllers/admin/banner/banner");
const secure = require("../../../middlewares/auth/secure");
const multer = require("multer");
const bannerControllerRouter = express.Router();
const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
});
bannerControllerRouter.post(
  "/banner",
  upload.fields([{ name: "banner", maxCount: 1 }]),
  bannerController.banner
);
bannerControllerRouter.get("/banner", bannerController.bannersList);
bannerControllerRouter.patch(
  "/banner/:bannerId",
  bannerController.toggleBannerStatus
);
module.exports = bannerControllerRouter;
