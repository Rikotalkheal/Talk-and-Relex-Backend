const admin = require("../../../config/firebase");
const Database = require("../../../connections/connection");
const Notification = Database.notification;

const sendNotification = async (req, res) => {
  const { title, body, token } = req.body;

  const message = {
    notification: {
      title: title,
      body: body,
    },
    token: token,
  };

  try {
    const response = await admin.messaging().send(message);
    res.status(200).json({
      success: true,
      message: "Notification sent successfully",
      response,
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Error sending notification", error });
  }
};

const notifications = async (req, res) => {
  try {
    const userId = req.params.id;
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const offset = (page - 1) * pageSize;

    const { count: totalNotifications, rows: notifications } =
      await Notification.findAndCountAll({
        where: { user_id: userId },
        limit: pageSize,
        offset: offset,
      });

    const totalPages = Math.ceil(totalNotifications / pageSize);

    res.status(200).send({
      message: "Notifications list",
      notifications: notifications,
      pagination: {
        totalItems: totalNotifications,
        totalPages: totalPages,
        currentPage: page,
        pageSize: pageSize,
      },
    });
  } catch (error) {
    console.error("Error fetching notifications:", error);
    res.status(500).send({
      message: "Error fetching notifications",
      error: error,
    });
  }
};

const readAllNotifications = async (req, res) => {
  try {
    const id = req.body.id;

    await Notification.update({ is_read: true }, { where: { user_id: id } });

    const notifications = await Notification.findAll({
      where: { user_id: id },
    });

    res.status(200).send({
      message: "All notifications marked as read",
      notifications: notifications,
    });
  } catch (error) {
    console.error("Error reading notifications:", error);
    res.status(500).send({
      message: "Error reading notifications",
      error: error.message,
    });
  }
};

module.exports = { sendNotification, notifications,readAllNotifications };
