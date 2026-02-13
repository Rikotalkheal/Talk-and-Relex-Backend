const Database = require("../../connections/connection");
const Admin = Database.admin;
const adminWallet = Database.adminWallet;
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const secretKey = "riko_talk!!!!##$$@##@#";
const User = Database.user;
const UserRecharge = Database.userRecharge;
const Session = Database.session;
const Gift = Database.gift;
const { Op, fn, col, literal } = require("sequelize");
const moment = require("moment-timezone");

const { Sequelize } = require("sequelize");
const register = async (req, res) => {
  try {
    const { email, firstName, lastName, password, role } = req.body;
    const admin = await Admin.findOne({ where: { email: email } });

    if (admin) {
      return res.status(409).json({
        message: "Admin already exists",
      });
    }

    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    const adminData = {
      firstName: firstName,
      lastName: lastName,
      email: email,
      role: role,
      password: hashedPassword,
    };

    const newAdmin = await Admin.create(adminData);

    if (role === "admin") {
      await adminWallet.create({
        admin_id: newAdmin.id,
        balance: 0.0,
      });
    }

    res.status(201).send({
      message: "Admin created",
      result: newAdmin,
    });
  } catch (error) {
    console.error("Error creating admin:", error);
    res.status(500).send({
      message: "Error creating admin",
      error: error.message,
    });
  }
};
const getLoginDetail = async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1]; // Extract the token from Bearer
  console.log("token", token);
  if (!token) {
    return res.status(401).json({ message: "No token provided" });
  }

  try {
    const decoded = jwt.verify(token, secretKey); // Verify token and decode user data
    const { id, role } = decoded;
    console.log("decoded", decoded);
    console.log("id", id);
    let user;

    user = await Admin.findOne({ where: { id: id } });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({
      message: "User data retrieved successfully",
      user: {
        id: user.id,
        first_name: user.firstName,
        last_name: user.lastName,
        email: user.email,
        role: user.role,
        token: user.token,
        charge_ratio: user.charge_ratio,
      },
    });
  } catch (error) {
    console.error("Error fetching user details:", error);
    return res.status(500).json({ message: "Failed to retrieve user details" });
  }
};
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const admin = await Admin.findOne({ where: { email: email } });

    if (!admin) {
      return res.status(404).json({
        message: "Admin not found",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, admin.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      { id: admin.id, role: admin.role },
      "riko_talk!!!!##$$@##@#",
      { expiresIn: "1d" }
    );

    admin.token = token;
    await admin.save();

    res.status(200).json({
      message: "Login successful",
      token: token,
      admin: admin,
    });
  } catch (error) {
    console.error("Error during login:", error);
    res.status(500).json({
      message: "Error during login",
      error: error.message,
    });
  }
};
const updateChargeRatio = async (req, res) => {
  try {
    const { id, charge } = req.body.id;
    console.log("req.body", req.body);

    if (!id || charge == null) {
      return res
        .status(400)
        .json({ message: "adminId and charge_ratio are required." });
    }

    const [updatedRows] = await Admin.update(
      { charge_ratio: charge },
      { where: { id: id } }
    );

    if (updatedRows === 0) {
      return res
        .status(404)
        .json({ message: "Admin not found or no changes made." });
    }
    res.status(200).json({ message: "Charge ratio updated successfully." });
  } catch (error) {
    console.error("Error updating charge ratio:", error);
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};
const getPercentageChange = (current, previous) => {
  if (previous === 0 && current === 0) {
    return { value: "0%", direction: "ups", class: "text-green" };
  }

  if (previous === 0) {
    return { value: "100%", direction: "ups", class: "text-green" };
  }

  const change = ((current - previous) / previous) * 100;

  return {
    value: `${Math.abs(change).toFixed(2)}%`,
    direction: change >= 0 ? "ups" : "down",
    class: change >= 0 ? "text-green" : "text-red",
  };
};

const dashboard = async (req, res) => {
  try {
    const setCustomDayRange = (date) => {
      const start = moment.tz(date, "Asia/Kolkata").startOf("day").toDate();
      const end = moment.tz(date, "Asia/Kolkata").endOf("day").toDate();
      return { start, end };
    };

    const todayRange = setCustomDayRange(moment.tz("Asia/Kolkata"));
    const yesterdayRange = setCustomDayRange(
      moment.tz("Asia/Kolkata").subtract(1, "day")
    );
    const monthStart = moment.tz("Asia/Kolkata").startOf("month").toDate();
    const monthEnd = moment.tz("Asia/Kolkata").endOf("month").toDate();
    const currentYearStart = moment.tz("Asia/Kolkata").startOf("year").toDate();
    const currentYearEnd = moment.tz("Asia/Kolkata").endOf("year").toDate();
    const lastMonthStart = moment
      .tz("Asia/Kolkata")
      .subtract(1, "month")
      .startOf("month")
      .toDate();
    const lastMonthEnd = moment
      .tz("Asia/Kolkata")
      .subtract(1, "month")
      .endOf("month")
      .toDate();
    const lastYearStart = moment
      .tz("Asia/Kolkata")
      .subtract(1, "year")
      .startOf("year")
      .toDate();
    const lastYearEnd = moment
      .tz("Asia/Kolkata")
      .subtract(1, "year")
      .endOf("year")
      .toDate();

    const totalUsers = await User.count({ where: { role: "user" } });
    const totalListeners = await User.count({ where: { role: "listener" } });

    const currentMonthUsers = await User.count({
      where: {
        role: "user",
        createdAt: { [Op.between]: [currentYearStart, currentYearEnd] },
      },
    });
    const lastMonthUsers = await User.count({
      where: {
        role: "user",
        createdAt: { [Op.between]: [lastYearStart, lastYearEnd] },
      },
    });
    const userPercentage = getPercentageChange(
      currentMonthUsers,
      lastMonthUsers
    );

    const currentMonthListeners = await User.count({
      where: {
        role: "listener",
        createdAt: { [Op.between]: [currentYearStart, currentYearEnd] },
      },
    });
    const lastMonthListeners = await User.count({
      where: {
        role: "listener",
        createdAt: { [Op.between]: [lastYearStart, lastYearEnd] },
      },
    });
    const listenerPercentage = getPercentageChange(
      currentMonthListeners,
      lastMonthListeners
    );

    const monthListenerEarningFromSessions = await Session.sum(
      "listener_credit",
      {
        where: { createdAt: { [Op.between]: [monthStart, monthEnd] } },
      }
    );
    const monthListenerEarningFromGifts = await Gift.sum("net_gift_amount", {
      where: {
        status: "success",
        transaction_date: { [Op.between]: [monthStart, monthEnd] },
      },
    });
    const monthListenerEarning =
      (monthListenerEarningFromSessions || 0) +
      (monthListenerEarningFromGifts || 0);

    const lastMonthListenerFromSessions = await Session.sum("listener_credit", {
      where: { createdAt: { [Op.between]: [lastMonthStart, lastMonthEnd] } },
    });
    const lastMonthListenerFromGifts = await Gift.sum("net_gift_amount", {
      where: {
        status: "success",
        transaction_date: { [Op.between]: [lastMonthStart, lastMonthEnd] },
      },
    });
    const lastMonthListenerEarning =
      (lastMonthListenerFromSessions || 0) + (lastMonthListenerFromGifts || 0);
    const listenerEarningPercentage = getPercentageChange(
      monthListenerEarning,
      lastMonthListenerEarning
    );

    const thisMonthRecharges = await UserRecharge.sum("net_recharge", {
      where: {
        status: "success",
        createdAt: { [Op.between]: [monthStart, monthEnd] },
      },
    });
    const lastMonthRecharges = await UserRecharge.sum("net_recharge", {
      where: {
        status: "success",
        createdAt: { [Op.between]: [lastMonthStart, lastMonthEnd] },
      },
    });
    const rechargePercentage = getPercentageChange(
      thisMonthRecharges || 0,
      lastMonthRecharges || 0
    );

    const monthAdminFromSessions = await Session.sum("admin_credit", {
      where: { createdAt: { [Op.between]: [monthStart, monthEnd] } },
    });
    const monthAdminFromGifts = await Gift.sum("admin_commission", {
      where: {
        status: "success",
        transaction_date: { [Op.between]: [monthStart, monthEnd] },
      },
    });
    const monthAdminCollection =
      (monthAdminFromSessions || 0) + (monthAdminFromGifts || 0);

    const lastMonthAdminFromSessions = await Session.sum("admin_credit", {
      where: { createdAt: { [Op.between]: [lastMonthStart, lastMonthEnd] } },
    });
    const lastMonthAdminFromGifts = await Gift.sum("admin_commission", {
      where: {
        status: "success",
        transaction_date: { [Op.between]: [lastMonthStart, lastMonthEnd] },
      },
    });
    const lastMonthAdminCollection =
      (lastMonthAdminFromSessions || 0) + (lastMonthAdminFromGifts || 0);
    const adminMonthPercentage = getPercentageChange(
      monthAdminCollection,
      lastMonthAdminCollection
    );

    const todayAdminFromSessions = await Session.sum("admin_credit", {
      where: {
        createdAt: { [Op.between]: [todayRange.start, todayRange.end] },
      },
    });
    const todayAdminFromGifts = await Gift.sum("admin_commission", {
      where: {
        status: "success",
        transaction_date: { [Op.between]: [todayRange.start, todayRange.end] },
      },
    });
    const todayAdminCollection =
      (todayAdminFromSessions || 0) + (todayAdminFromGifts || 0);

    const yesterdayAdminFromSessions = await Session.sum("admin_credit", {
      where: {
        createdAt: { [Op.between]: [yesterdayRange.start, yesterdayRange.end] },
      },
    });
    const yesterdayAdminFromGifts = await Gift.sum("admin_commission", {
      where: {
        status: "success",
        transaction_date: {
          [Op.between]: [yesterdayRange.start, yesterdayRange.end],
        },
      },
    });
    const yesterdayAdminCollection =
      (yesterdayAdminFromSessions || 0) + (yesterdayAdminFromGifts || 0);
    const todayAdminPercentage = getPercentageChange(
      todayAdminCollection,
      yesterdayAdminCollection
    );

    const todayListenerFromSessions = await Session.sum("listener_credit", {
      where: {
        createdAt: { [Op.between]: [todayRange.start, todayRange.end] },
      },
    });
    const todayListenerFromGifts = await Gift.sum("net_gift_amount", {
      where: {
        status: "success",
        transaction_date: { [Op.between]: [todayRange.start, todayRange.end] },
      },
    });
    const todayListenerEarning =
      (todayListenerFromSessions || 0) + (todayListenerFromGifts || 0);

    const yesterdayListenerFromSessions = await Session.sum("listener_credit", {
      where: {
        createdAt: { [Op.between]: [yesterdayRange.start, yesterdayRange.end] },
      },
    });
    const yesterdayListenerFromGifts = await Gift.sum("net_gift_amount", {
      where: {
        status: "success",
        transaction_date: {
          [Op.between]: [yesterdayRange.start, yesterdayRange.end],
        },
      },
    });
    const yesterdayListenerEarning =
      (yesterdayListenerFromSessions || 0) + (yesterdayListenerFromGifts || 0);
    const todayListenerPercentage = getPercentageChange(
      todayListenerEarning,
      yesterdayListenerEarning
    );

    const todayRecharges = await UserRecharge.sum("net_recharge", {
      where: {
        status: "success",
        createdAt: { [Op.between]: [todayRange.start, todayRange.end] },
      },
    });
    const yesterdayRecharges = await UserRecharge.sum("net_recharge", {
      where: {
        status: "success",
        createdAt: { [Op.between]: [yesterdayRange.start, yesterdayRange.end] },
      },
    });
    const todayRechargePercentage = getPercentageChange(
      todayRecharges || 0,
      yesterdayRecharges || 0
    );

    const dashboardDetails = [
      {
        title: "Total User",
        amount: `${totalUsers || 0}`,
        percentage: userPercentage.value,
        icon: "user",
        growth: userPercentage.direction,
        growthClass: userPercentage.class,
        backgroundClass: "blue",
      },
      {
        title: "Total Listeners",
        amount: `${totalListeners || 0}`,
        percentage: listenerPercentage.value,
        icon: "headphone",
        growth: listenerPercentage.direction,
        growthClass: listenerPercentage.class,
        backgroundClass: "purple",
      },
      {
        title: "This Month listener earnings",
        amount: `${monthListenerEarning || 0}`,
        percentage: listenerEarningPercentage.value,
        icon: "yellowAmount",
        growth: listenerEarningPercentage.direction,
        growthClass: listenerEarningPercentage.class,
        backgroundClass: "yellow",
      },
      {
        title: "This Month Recharge",
        amount: `${thisMonthRecharges || 0}`,
        percentage: rechargePercentage.value,
        icon: "greenAmount",
        growth: rechargePercentage.direction,
        growthClass: rechargePercentage.class,
        backgroundClass: "green",
      },
      {
        title: "This Month Admin collection",
        amount: `${monthAdminCollection || 0}`,
        percentage: adminMonthPercentage.value,
        icon: "purpleAmount",
        growth: adminMonthPercentage.direction,
        growthClass: adminMonthPercentage.class,
        backgroundClass: "purple",
      },
      {
        title: "Today's Admin collection",
        amount: `${todayAdminCollection || 0}`,
        percentage: todayAdminPercentage.value,
        icon: "soilGreenAmount",
        growth: todayAdminPercentage.direction,
        growthClass: todayAdminPercentage.class,
        backgroundClass: "soil-green",
      },
      {
        title: "Today’s listener Earnings",
        amount: `${todayListenerEarning || 0}`,
        percentage: todayListenerPercentage.value,
        icon: "brownAmount",
        growth: todayListenerPercentage.direction,
        growthClass: todayListenerPercentage.class,
        backgroundClass: "brown",
      },
      {
        title: "Today’s Recharges",
        amount: `${todayRecharges || 0}`,
        percentage: todayRechargePercentage.value,
        icon: "greyAmount",
        growth: todayRechargePercentage.direction,
        growthClass: todayRechargePercentage.class,
        backgroundClass: "grey",
      },
    ];

    return res.status(200).json({ dashboardDetails });
  } catch (error) {
    console.error("Error fetching dashboard data:", error);
    return res
      .status(500)
      .json({ message: "Internal server error", error: error.message });
  }
};

const graph = async (req, res) => {
  try {
    const { type } = req.query; // "daily", "monthly", or "yearly"

    let groupByFormat;
    let startDate;
    let endDate = moment().endOf("day").toDate();

    switch (type) {
      case "daily":
        groupByFormat = "%Y-%m-%d";
        startDate = moment().subtract(6, "days").startOf("day").toDate(); // last 7 days
        break;
      case "monthly":
        groupByFormat = "%Y-%m";
        startDate = moment().subtract(11, "months").startOf("month").toDate(); // last 12 months
        break;
      case "yearly":
        groupByFormat = "%Y";
        startDate = moment().subtract(4, "years").startOf("year").toDate(); // last 5 years
        break;
      default:
        return res.status(400).json({ message: "Invalid type provided" });
    }

    const whereUser = {
      role: "user",
      createdAt: {
        [Sequelize.Op.between]: [startDate, endDate],
      },
    };

    const whereListener = {
      role: "listener",
      createdAt: {
        [Sequelize.Op.between]: [startDate, endDate],
      },
    };

    const userStats = await User.findAll({
      attributes: [
        [
          Sequelize.fn(
            "DATE_FORMAT",
            Sequelize.col("createdAt"),
            groupByFormat
          ),
          "label",
        ],
        [Sequelize.fn("COUNT", Sequelize.col("*")), "count"],
      ],
      where: whereUser,
      group: [
        Sequelize.fn("DATE_FORMAT", Sequelize.col("createdAt"), groupByFormat),
      ],
      order: [Sequelize.literal("label DESC")],
    });

    const listenerStats = await User.findAll({
      attributes: [
        [
          Sequelize.fn(
            "DATE_FORMAT",
            Sequelize.col("createdAt"),
            groupByFormat
          ),
          "label",
        ],
        [Sequelize.fn("COUNT", Sequelize.col("*")), "count"],
      ],
      where: whereListener,
      group: [
        Sequelize.fn("DATE_FORMAT", Sequelize.col("createdAt"), groupByFormat),
      ],
      order: [Sequelize.literal("label DESC")],
    });

    // Generate complete label range
    const labels = [];
    const range = type === "daily" ? 7 : type === "monthly" ? 12 : 5;
    for (let i = range - 1; i >= 0; i--) {
      let label;
      if (type === "daily")
        label = moment().subtract(i, "days").format("YYYY-MM-DD");
      if (type === "monthly")
        label = moment().subtract(i, "months").format("YYYY-MM");
      if (type === "yearly")
        label = moment().subtract(i, "years").format("YYYY");
      labels.push(label);
    }

    const formatData = (stats, labels) => {
      const map = new Map(
        stats.map((item) => [item.get("label"), item.get("count")])
      );
      return labels.map((label) => map.get(label) || 0);
    };

    res.json({
      labels,
      users: formatData(userStats, labels),
      listeners: formatData(listenerStats, labels),
    });
  } catch (error) {
    console.error("Error fetching graph data:", error);
    res
      .status(500)
      .json({ message: "Internal server error", error: error.message });
  }
};
const resetAdminPassword = async (req, res) => {
  try {
    const { adminId, newPassword, oldPassword } = req.body;

    if (!adminId || !newPassword || !oldPassword) {
      return res
        .status(400)
        .json({ message: "Missing adminId or password or old password " });
    }

    const admin = await Admin.findOne({ where: { id: adminId } });
    const isOldPasswordValid = await bcrypt.compare(
      oldPassword,
      admin.password
    );
    if (!isOldPasswordValid) {
      return res.status(401).json({
        message: "Old password is incorrect",
      });
    }
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    if (!admin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    await admin.update({ password: hashedPassword });

    res.json({ success: true, message: "Password updated successfully" });
  } catch (error) {
    console.error("Reset password error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};
const logout = async (req, res) => {
  try {
    const { adminId } = req.body;

    if (!adminId) {
      return res.status(400).json({ message: "Admin ID is required" });
    }

    const admin = await Admin.findOne({ where: { id: adminId } });

    if (!admin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    // Clear the token
    admin.token = null;
    await admin.save();

    return res.status(200).json({ message: "Logout successful" });
  } catch (error) {
    console.error("Error during logout:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

module.exports = {
  register,
  login,
  updateChargeRatio,
  getLoginDetail,
  dashboard,
  graph,
  resetAdminPassword,
  logout,
};
