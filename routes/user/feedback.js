const express = require("express");
const feedback = require("../../controllers/user/feedback/feedback");
const secure = require("../../middlewares/auth/secure");
const feedbackControllerRouter = express.Router();

feedbackControllerRouter.post("/feedback",secure(["user","listener","admin"]), feedback.feedback);
feedbackControllerRouter.delete("/feedback/:id",secure(["user","listener","admin"]), feedback.deleteFeedback);
module.exports = feedbackControllerRouter;
