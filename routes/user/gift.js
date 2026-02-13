const express = require("express");
const giftController = require("../../controllers/user/gift/gift");
const secure = require("../../middlewares/auth/secure");
const giftControllerRouter = express.Router();

giftControllerRouter.post(
  "/gift",secure(["user","listener","admin"]),
  giftController.gift
);
giftControllerRouter.post("/gift-payment-verify",secure(["user","listener","admin"]), giftController.verifyGiftPayment);
giftControllerRouter.post("/gift-webhook", express.raw({ type: 'application/json' }), giftController.webhookHandler);
module.exports = giftControllerRouter;
