const express = require("express");
const coupenController = require("../../../controllers/admin/coupen/coupen");
const secure = require("../../../middlewares/auth/secure");
const coupenControllerRouter = express.Router();

coupenControllerRouter.post("/coupen", coupenController.coupen);
coupenControllerRouter.get("/coupen-data",secure(["user","admin"]), coupenController.coupenData);
coupenControllerRouter.put("/coupen", coupenController.updateCoupen);
coupenControllerRouter.delete(
  "/coupen",
  coupenController.deleteCoupen
);
coupenControllerRouter.put(
  "/coupen-status/:id",secure(["admin"]),
  coupenController.toggleCoupenStatus
);


//admin
coupenControllerRouter.get("/coupens/list", coupenController.coupenDataAdmin);
module.exports = coupenControllerRouter;
