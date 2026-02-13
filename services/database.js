const Database = require("../connections/connection");
const { Op } = require("sequelize");
const ActiveUser = Database.activeUsers;

module.exports = {
  async setUser(userId, socketId, name, chatType = null, ip = null, userAgent = null) {
    console.log("chat", chatType);

    const existingUser = await ActiveUser.findOne({
      where: { userId: userId },
    });
    if (existingUser) {
      const updateData = {};
      if (socketId) updateData.socketId = socketId;
      if (name) updateData.name = name;
      if (chatType !== null) updateData.chatType = chatType;
      if (chatType === null) updateData.chatType = null;
      if (ip) updateData.ip = ip;
      if (userAgent) updateData.userAgent = userAgent;
      updateData.lastSeen = new Date();
      await existingUser.update(updateData);
    } else {
      await ActiveUser.create({ 
        userId, 
        socketId, 
        name, 
        chatType,
        ip,
        userAgent,
        lastSeen: new Date()
      });
    }
  },

  async getUser(userId) {
    return await ActiveUser.findOne({ where: { userId: userId } });
  },
  async getUserSocket(socketId) {
    return await ActiveUser.findOne({ where: { socketId: socketId } });
  },
  async getAllUsers() {
    return await ActiveUser.findAll();
  },

  async deleteUser(userId) {
    await ActiveUser.destroy({ where: { userId } });
  },

  async findUserByIpAndUserAgent(ip, userAgent, maxAgeMinutes = 5) {
    // Only search if both IP and userAgent are provided
    if (!ip || !userAgent) {
      return null;
    }
    
    const maxAge = new Date(Date.now() - maxAgeMinutes * 60 * 1000);
    return await ActiveUser.findOne({
      where: {
        ip: ip,
        userAgent: userAgent,
        lastSeen: {
          [Op.gte]: maxAge,
        },
      },
      order: [["lastSeen", "DESC"]],
    });
  },

  async updateLastSeen(userId) {
    await ActiveUser.update(
      { lastSeen: new Date() },
      { where: { userId } }
    );
  },
};
