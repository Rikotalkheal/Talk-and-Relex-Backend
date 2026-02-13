const Database = require("../../../connections/connection");
const Wallet = Database.listenerWallet;
const Gift = Database.gift;
const GiftPlan = Database.giftPlan;
const Razorpay = require("razorpay");
const crypto = require("crypto");
const {
  getSocket,
  sendGiftNotification,
  refreshListenerWallet,
  refreshUserWallet,
} = require("../../../services/socketService");
const GstRecords = Database.GstRecords;
const Gst = Database.Gst;
const userRecharge = Database.userRecharge;
const Admin = Database.admin;
const User = Database.user;
const Session = Database.session;
const isLive = process.env.NODE_ENV === "production";

const razorpay = new Razorpay({
  key_id: isLive
    ? process.env.RAZORPAY_LIVE_KEY_ID
    : process.env.RAZORPAY_TEST_KEY_ID,
  key_secret: isLive
    ? process.env.RAZORPAY_LIVE_KEY_SECRET
    : process.env.RAZORPAY_TEST_KEY_SECRET,
});
const gift = async (req, res) => {
  try {
    const {
      user_id,
      listener_id,
      amount,
      type,
      name,
      country,
      state,
      plan_id,
    } = req.body;

    if (
      !user_id ||
      !listener_id ||
      !amount ||
      !type ||
      !name ||
      !country ||
      !state
    ) {
      return res.status(400).json({
        message:
          "user_id, listener_id, amount, type, name, country, and state are required",
      });
    }

    const plan = await GiftPlan.findOne({ where: { id: plan_id } });
    if (!plan) {
      return res.status(404).json({ message: "Invalid plan_id" });
    }

    const gstAmount = plan.gst_amount;
    const amountAfterGst = amount - gstAmount;
    console.log("gst-----", gstAmount);
    console.log("amountAfterGst-----", amountAfterGst);
    if (amountAfterGst <= 0) {
      return res
        .status(400)
        .json({ message: "Invalid amount after GST deduction" });
    }

    const adminId = process.env.ADMIN_ID;
    const admin = await Admin.findOne({ where: { id: adminId } });

    if (!admin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    const chargeRatio = admin.charge_ratio || 0;
    const adminCommission = (amountAfterGst * chargeRatio) / 100;
    console.log("adminCommission", adminCommission);

    const listenerNetAmount = amountAfterGst - adminCommission;
    console.log("listenerNetAmount", listenerNetAmount);
    if (listenerNetAmount <= 0) {
      return res.status(400).json({ message: "Invalid listener net amount" });
    }

    const options = {
      amount: Math.round(amount * 100),
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
    };

    const order = await razorpay.orders.create(options);

    await Gift.create({
      user_id,
      listener_id,
      amount,
      type,
      razorpay_order_id: order.id,
      status: "pending",
      name,
      country,
      state,
      net_gift_amount: listenerNetAmount,
      transaction_date: new Date(),
      gst_amount: gstAmount,
      admin_commission: adminCommission,
    });

    return res.status(200).json({
      message: "Order created successfully",
      order,
    });
  } catch (error) {
    console.error("Error creating Razorpay order:", error);
    res.status(500).json({
      message: "Error creating Razorpay order",
      error: error.message,
    });
  }
};

// const gift = async (req, res) => {
//   try {
//     const { user_id, listener_id, amount, type, name, country, state ,plan_id} =
//       req.body;

//     if (
//       !user_id ||
//       !listener_id ||
//       !amount ||
//       !type ||
//       !name ||
//       !country ||
//       !state
//     ) {
//       return res.status(400).json({
//         message:
//           "user_id, listener_id, amount, type, name, country, and state are required",
//       });
//     }

//     const gstPercentage = 18;
//     const gstAmount = (amount * gstPercentage) / 100;
//     const netAmount = amount - gstAmount;

//     const adminId = process.env.ADMIN_ID;
//     const admin = await Admin.findOne({ where: { id: adminId } });

//     if (!admin) {
//       return res.status(404).json({ message: "Admin not found" });
//     }

//     const chargeRatio = admin.charge_ratio || 0;
//     const adminCommission = (amount * chargeRatio) / 100;
//     const listenerNetAmount = netAmount - adminCommission;

//     const options = {
//       amount: Math.round(amount * 100),
//       currency: "INR",
//       receipt: `receipt_${Date.now()}`,
//     };

//     const order = await razorpay.orders.create(options);

//     await Gift.create({
//       user_id,
//       listener_id,
//       amount,
//       type,
//       razorpay_order_id: order.id,
//       status: "pending",
//       name,
//       gst: gstPercentage,
//       country,
//       state,
//       net_gift_amount: listenerNetAmount,
//       transaction_date: new Date(),
//       gst_amount: gstAmount,
//       admin_commission: adminCommission,
//     });

//     return res.status(200).json({
//       message: "Order created successfully",
//       order,
//     });
//   } catch (error) {
//     console.error("Error creating Razorpay order:", error);
//     res.status(500).json({
//       message: "Error creating Razorpay order",
//       error: error.message,
//     });
//   }
// };

const verifyGiftPayment = async (req, res) => {
  try {
    const {
      order_id,
      payment_id,
      signature,
      user_id,
      listener_id,
      type,
      state,
    } = req.body;

    if (
      !order_id ||
      !listener_id ||
      !payment_id ||
      !signature ||
      !user_id ||
      !type ||
      !state
    ) {
      return res.status(400).json({ message: "Invalid payment details" });
    }

    const gstData = await Gst.findOne({});
    if (!gstData) {
      return res.status(404).json({ message: "GST data not found" });
    }

    const gstPercentage = gstData.percentage;

    const hmac = crypto.createHmac(
      "sha256",
      isLive
        ? process.env.RAZORPAY_LIVE_KEY_SECRET
        : process.env.RAZORPAY_TEST_KEY_SECRET
    );
    hmac.update(order_id + "|" + payment_id);
    const generatedSignature = hmac.digest("hex");

    if (generatedSignature !== signature) {
      await Gift.update(
        { status: "failed" },
        { where: { razorpay_order_id: order_id } }
      );
      return res.status(400).json({ message: "Invalid payment signature" });
    }

    const wallet = await Wallet.findOne({ where: { listener_id } });

    if (!wallet) {
      return res.status(404).json({ message: "Wallet not found for listener" });
    }
    console.log("razorpay_id", order_id);
    const order = await Gift.findOne({
      where: { razorpay_order_id: order_id },
    });
    console.log("order", order);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }
    if (order?.status === "pending" || order?.status === "failed") {
      const amo = order.amount - order.gst_amount;
      const gstAmount = (amo * gstPercentage) / 100;
      console.log("gstAmount", gstAmount);
      const netAmount = parseFloat(order.amount - gstAmount);
      console.log("netAmount", netAmount);
      const adminId = process.env.ADMIN_ID;
      const admin = await Admin.findOne({ where: { id: adminId } });

      if (!admin) {
        return res.status(404).json({ message: "Admin not found" });
      }

      const chargeRatio = admin.charge_ratio || 0;
      const adminCommission = (netAmount * chargeRatio) / 100;
      const listenerNetAmount = netAmount - adminCommission;

      wallet.balance = parseFloat(wallet.balance) + listenerNetAmount;
      await wallet.save();
      console.log(
        "balnce------",
        parseFloat(wallet.balance) + listenerNetAmount
      );
      console.log("second-test", wallet.balance);

      order.status = "success";
      order.razorpay_payment_id = payment_id;
      order.razorpay_signature = signature;
      order.gst = gstPercentage;
      order.net_gift_amount = listenerNetAmount;
      order.transaction_date = new Date();
      order.admin_commission = adminCommission;
      await order.save();

      await GstRecords.create({
        percentage: gstPercentage,
        type,
        amount: gstAmount,
        state,
      });

      // Send notifications to both parties about the gift
      try {
        // amount is order.amount
        await sendGiftNotification(
          order.user_id,
          order.listener_id,
          order.amount,
          order.net_gift_amount
        );
      } catch (err) {
        console.error(
          "Error sending gift notification (verifyGiftPayment):",
          err.message || err
        );
      }

      // Refresh wallets for both user and listener
      await refreshListenerWallet("", listener_id);
      await refreshUserWallet("", user_id);

      return res.status(200).json({
        message: "Payment verified",
        order,
      });
    }

    // const recharges = await userRecharge.findAll({
    //   where: { user_id: user_id },
    //   order: [["createdAt", "DESC"]],
    // });

    // const gifts = await Gift.findAll({
    //   where: { user_id: user_id },
    //   order: [["createdAt", "DESC"]],
    // });

    // const sessions = await Session.findAll({
    //   where: { user_id: user_id },
    //   order: [["createdAt", "DESC"]],
    // });

    // const listeners = await User.findAll({ where: { role: "listener" } });

    // const giftsWithFullName = gifts.map((gift) => {
    //   const listener = listeners.find(
    //     (listener) => listener.id === gift.listener_id
    //   );
    //   return {
    //     ...gift.toJSON(),
    //     giftTo: listener ? listener.fullName : "Unknown",
    //   };
    // });

    // const sessionsWithType = sessions.map((session) => ({
    //   ...session.toJSON(),
    //   type: "session",
    //   sessionType: session.session_type,
    // }));

    // const combinedData = [
    //   ...recharges.map((r) => ({ ...r.toJSON(), type: "recharge" })),
    //   ...giftsWithFullName.map((g) => ({ ...g, type: "gift" })),
    //   ...sessionsWithType,
    // ];

    // combinedData.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    // const io = getSocket();
    // io.emit("updatedTransaction", {
    //   message:
    //     "Updated transaction data including recharges, gifts, and sessions",
    //   transactions: combinedData,
    // });
  } catch (error) {
    console.error("Error verifying payment:", error);
    res.status(500).json({
      message: "Error verifying payment",
      error: error.message,
    });
  }
};

const webhookHandler = async (req, res) => {
  try {
    const webhookSecret = "hqUw@3@Vu35b6Z2";
    const signature = req.headers["x-razorpay-signature"];
    const body = JSON.stringify(req.body);

    // Verify webhook signature
    const hmac = crypto.createHmac("sha256", webhookSecret);
    hmac.update(body);
    const generatedSignature = hmac.digest("hex");

    if (generatedSignature !== signature) {
      return res.status(400).json({ message: "Invalid webhook signature" });
    }

    const { event, payload } = req.body;

    if (event === "payment.captured") {
      const payment = payload.payment.entity;

      const order = await Gift.findOne({
        where: { razorpay_order_id: payment.order_id },
      });

      if (!order) {
        return res.status(404).json({ message: "Order not found" });
      }

      if (order.status === "success") {
        return res.status(200).json({ message: "Payment already processed" });
      }

      const gstData = await Gst.findOne({});
      if (!gstData) {
        return res.status(404).json({ message: "GST data not found" });
      }
      const gstPercentage = gstData.percentage;

      // Calculate amounts like verifyGiftPayment
      const amo = order.amount - order.gst_amount;
      const gstAmount = (amo * gstPercentage) / 100;
      const netAmount = parseFloat(order.amount - gstAmount);

      const adminId = process.env.ADMIN_ID;
      const admin = await Admin.findOne({ where: { id: adminId } });

      if (!admin) {
        return res.status(404).json({ message: "Admin not found" });
      }

      const chargeRatio = admin.charge_ratio || 0;
      const adminCommission = (netAmount * chargeRatio) / 100;
      const listenerNetAmount = netAmount - adminCommission;

      const wallet = await Wallet.findOne({
        where: { listener_id: order.listener_id },
      });

      if (!wallet) {
        return res.status(404).json({ message: "Wallet not found" });
      }

      wallet.balance = parseFloat(wallet.balance) + listenerNetAmount;
      await wallet.save();

      const user = await User.findOne({ where: { id: order?.user_id } });

      // Update order details
      order.status = "success";
      order.razorpay_payment_id = payment.id;
      order.gst = gstPercentage;
      order.net_gift_amount = listenerNetAmount;
      order.transaction_date = new Date();
      order.admin_commission = adminCommission;
      await order.save();

      // Save GST record
      await GstRecords.create({
        percentage: gstPercentage,
        type: "gift",
        amount: gstAmount,
        state: user?.state,
      });

      // Send notifications to both parties about the gift
      await sendGiftNotification(
        order.user_id,
        order.listener_id,
        order.amount,
        order.net_gift_amount
      );

      await refreshListenerWallet("", order.listener_id);
      await refreshUserWallet("", order.user_id);

      return res
        .status(200)
        .json({ message: "Payment processed successfully" });
    }

    return res.status(200).json({ message: "Webhook received" });
  } catch (error) {
    console.error("Error processing webhook:", error);
    res.status(500).json({ message: "Webhook error", error: error.message });
  }
};

module.exports = {
  gift,
  verifyGiftPayment,
  webhookHandler,
};
