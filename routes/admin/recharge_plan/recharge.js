const express = require("express");
const rechargePlans = require("../../../controllers/admin/recharge_plans/recharge");
const secure = require("../../../middlewares/auth/secure");
const rechargePlansRouter = express.Router();

rechargePlansRouter.post(
  "/create",
  rechargePlans.createNewRecharPlan
);
rechargePlansRouter.get("/recharge-plans-data", rechargePlans.plansData);
rechargePlansRouter.put(
  "/edit",
  rechargePlans.updateRechargePlan
);
rechargePlansRouter.get("/list", rechargePlans.plansListAdmin);
rechargePlansRouter.post("/highlight", rechargePlans.highlightPlan);
rechargePlansRouter.delete("/delete", rechargePlans.deleteRechargePlan);

module.exports = rechargePlansRouter;
