const express = require("express");
const rechargeController = require("../../controllers/user/recharge/recharge");
const secure = require("../../middlewares/auth/secure");
const rechargeControllerRouter = express.Router();

rechargeControllerRouter.post(
  "/recharge",secure(["user", "listener", "admin"]),
  rechargeController.recharge,
);
rechargeControllerRouter.get(
  "/transaction-data",secure(["user","listener","admin"]),
  rechargeController.rechargeData
);
rechargeControllerRouter.post(
  "/user-refund",secure(["admin"]),
  rechargeController.userManualRefund
);
rechargeControllerRouter.post(
  "/listener-refund",secure(["admin"]),
  rechargeController.listenerManualRefund
);
rechargeControllerRouter.get(
  "/listener-transaction-data", secure(["user","listener","admin"]),
  rechargeController.listenersTransaction
);
rechargeControllerRouter.post("/payment-verify",secure(["user","listener","admin"]), rechargeController.verifyRecharge);
rechargeControllerRouter.post("/webhook", express.raw({ type: 'application/json' }), rechargeController.webhookHandler);
module.exports = rechargeControllerRouter;
