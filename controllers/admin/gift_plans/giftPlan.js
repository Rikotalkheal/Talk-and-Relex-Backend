const Database = require("../../../connections/connection");
const giftPlan = Database.giftPlan;
const createGiftPlan = async (req, res) => {
  try {
    const { gift_amount } = req.body.amount;

    if (!gift_amount) {
      return res.status(400).send({ message: "Gift amount is required" });
    }

    const gstPercentage = 18;
    const gstAmount = (gift_amount * gstPercentage) / 100;
    const netAmount = gift_amount;
    const payable_amount = netAmount + gstAmount;
    const data = {
      gift_amount,
      gst_amount: gstAmount,
      net_amount: netAmount,
      payable_amount,
    };

    const result = await giftPlan.create(data);

    res.status(200).send({
      message: "Gift plan created successfully",
      plan: result,
    });
  } catch (error) {
    console.error("Error creating gift plan:", error);
    res.status(500).send({
      message: "Error creating gift plan",
      error: error.message,
    });
  }
};

const getGiftPlans = async (req, res) => {
  try {
    const plans = await giftPlan.findAll({
      order: [['gift_amount', 'ASC']],
    });

    const transformedPlans = plans.map((plan) => {
      const data = plan.toJSON();

      return {
        id: data.id,
        recharge_amount: parseInt(data.gift_amount),
        gst_amount: parseInt(data.gst_amount),
        net_amount: parseInt(data.net_amount),
        payable_amount: parseInt(data.payable_amount),
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });

    res.status(200).send({
      message: "Gift plans fetched successfully",
      plans: transformedPlans,
    });
  } catch (error) {
    console.error("Error fetching gift plans:", error);
    res.status(500).send({
      message: "Error fetching gift plans",
      error: error.message,
    });
  }
};

const getGiftPlansAdmin = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;

    const pageNumber = parseInt(page);
    const limitNumber = parseInt(limit);

    // Define query conditions
    const query = {};
    if (search) {
      query.gift_amount = {
        [Op.like]: `%${search}%`,
      };
    }

    // Get the total count of matching records
    const total = await giftPlan.count({
      where: query,
    });

    // Get the paginated result set
    const plans = await giftPlan.findAll({
      where: query,
      offset: (pageNumber - 1) * limitNumber,
      limit: limitNumber,
      order: [["createdAt", "DESC"]],
    });

    // Send the response with the data
    res.status(200).json({
      message: "Gift plans fetched successfully",
      total,
      page: pageNumber,
      limit: limitNumber,
      plans,
    });
  } catch (error) {
    console.error("Error fetching gift plans:", error);
    res.status(500).json({
      message: "Error fetching gift plans",
      error: error.message,
    });
  }
};

const updateGiftPlan = async (req, res) => {
  try {
    const { id, updates } = req.body.amount;
const gift_amount = updates.gift_amount
console.log("gi",gift_amount);

    if (!gift_amount) {
      return res.status(400).send({ message: "Gift amount is required" });
    }

    const gstPercentage = 18;
    const gstAmount = (gift_amount * gstPercentage) / 100;
    const netAmount = gift_amount - gstAmount;
    const payable_amount = netAmount + gstAmount;
    const data = {
      gift_amount,
      gst_amount: gstAmount,
      net_amount: netAmount,
      payable_amount,
    };

    const result = await giftPlan.update(data, { where: { id } });

    if (result[0] === 0) {
      return res.status(404).send({ message: "Gift plan not found" });
    }

    res.status(200).send({
      message: "Gift plan updated successfully",
    });
  } catch (error) {
    console.error("Error updating gift plan:", error);
    res.status(500).send({
      message: "Error updating gift plan",
      error: error.message,
    });
  }
};

const deleteGiftPlan = async (req, res) => {
  try {
    const { id } = req.body;

    const result = await giftPlan.destroy({ where: { id } });

    if (!result) {
      return res.status(404).send({ message: "Gift plan not found" });
    }

    res.status(200).send({
      message: "Gift plan deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting gift plan:", error);
    res.status(500).send({
      message: "Error deleting gift plan",
      error: error.message,
    });
  }
};

module.exports = {
  createGiftPlan,
  getGiftPlans,
  updateGiftPlan,
  deleteGiftPlan,
  getGiftPlansAdmin,
};
