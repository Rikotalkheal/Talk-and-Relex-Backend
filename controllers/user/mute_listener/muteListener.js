const Database = require("../../../connections/connection");
const MutedListener = Database.muteListener;
const Listener = Database.listenerProfile;
const User = Database.user;
const { Op, literal } = require("sequelize");

const muteListener = async (req, res) => {
  const { userId, listenerId } = req.body;
  try {
    const existing = await MutedListener.findOne({
      where: { userId, listenerId },
      raw: true,
    });
    if (existing) {
      return res
        .status(400)
        .json({ message: "Listener is already muted by this user." });
    }
    const entry = await MutedListener.create({ userId, listenerId });
    return res
      .status(200)
      .json({ message: "Listener muted successfully.", entry });
  } catch (error) {
    return res
      .status(500)
      .json({
        message: "An error occurred while muting the listener.",
        error: error.message,
      });
  }
};

const getMuteListenerData = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const whereSearch = search
      ? {
          [Op.or]: [
            literal(
              `LOWER(listenerInfo.display_name) LIKE '%${search.toLowerCase()}%'`
            ),
            literal(
              `LOWER(userInfo.fullName) LIKE '%${search.toLowerCase()}%'`
            ),
          ],
        }
      : {};

    const { count, rows } = await MutedListener.findAndCountAll({
      where: whereSearch,
      offset,
      limit: parseInt(limit),
      include: [
        {
          model: Listener,
          as: "listenerInfo",
          attributes: ["display_name"],
          required: false,
        },
        {
          model: User,
          as: "userInfo",
          attributes: ["fullName"],
          where: { role: "user" },
          required: false,
        },
      ],
      raw: true,
      nest: true,
      distinct: true,
    });

    return res.status(200).json({
      message: "Muted listener data retrieved successfully",
      data: rows,
      meta: {
        total: count,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(count / limit),
      },
    });
  } catch (error) {
    return res
      .status(500)
      .json({
        message: "An error occurred while retrieving the data.",
        error: error.message,
      });
  }
};

const unmuteListener = async (req, res) => {
  const { listenerId, userId } = req.body;
  try {
    const deletedCount = await MutedListener.destroy({
      where: { userId, listenerId },
    });
    if (deletedCount === 0) {
      return res
        .status(404)
        .json({ message: "Listener is not muted by this user." });
    }
    return res.status(200).json({ message: "Listener unmuted successfully." });
  } catch (error) {
    return res
      .status(500)
      .json({
        message: "An error occurred while unmuting the listener.",
        error: error.message,
      });
  }
};

module.exports = {
  muteListener,
  getMuteListenerData,
  unmuteListener,
};
