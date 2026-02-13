const express = require("express");
const giftPlans = require("../../../controllers/admin/gift_plans/giftPlan");
const secure = require("../../../middlewares/auth/secure");
const giftPlansRouter = express.Router();

giftPlansRouter.post("/create", giftPlans.createGiftPlan);
giftPlansRouter.get("/gift-plans-data", giftPlans.getGiftPlans);
giftPlansRouter.get("/list", giftPlans.getGiftPlansAdmin);
giftPlansRouter.put("/edit", giftPlans.updateGiftPlan);
giftPlansRouter.delete("/delete", giftPlans.deleteGiftPlan);
module.exports = giftPlansRouter;
