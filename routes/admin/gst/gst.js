const express = require("express");
const gstController = require("../../../controllers/admin/gst/gst");
const secure = require("../../../middlewares/auth/secure");
const gstControllerRouter = express.Router();

gstControllerRouter.post("/gst",secure(["admin"]), gstController.gst);
gstControllerRouter.put("/gst/:id",secure(["admin"]), gstController.editGst);


module.exports = gstControllerRouter;
