const Database = require("../../../connections/connection");
const BlockedListener = Database.blockListener;
const Listener = Database.listenerProfile;
const User = Database.user;
const { Op, fn, col, where, literal } = require("sequelize");

const blockListener = async (req, res) => {
  const { userId, listenerId } = req.body;
  try {
    const existingBlock = await BlockedListener.findOne({
      where: { userId, listenerId },
      raw: true,
    });

    if (existingBlock) {
      return res
        .status(400)
        .json({ message: "Listener is already blocked by this user." });
    }
    const blockEntry = await BlockedListener.create({ userId, listenerId });

    return res
      .status(200)
      .json({ message: "Listener blocked successfully.", blockEntry });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "An error occurred while blocking the listener." });
  }
};

const getBlockListenerData = async (req, res) => {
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

    const { count, rows } = await BlockedListener.findAndCountAll({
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
      message: "Blocked listener data retrieved successfully",
      data: rows,
      meta: {
        total: count,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(count / limit),
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "An error occurred while retrieving the listener data.",
      error: error.message,
    });
  }
};

const unblockListener = async (req, res) => {
  const { listenerId, userId } = req.body;

  try {
    const deletedCount = await BlockedListener.destroy({
      where: { userId: userId, listenerId: listenerId },
    });

    if (deletedCount === 0) {
      return res
        .status(404)
        .json({ message: "Listener is not blocked by this user." });
    }

    return res
      .status(200)
      .json({ message: "Listener unblocked successfully." });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "An error occurred while unblocking the listener." });
  }
};

module.exports = {
  blockListener,
  getBlockListenerData,
  unblockListener,
};
