module.exports = (sequelize, DataTypes) => {
  const listenerProfile = sequelize.define("listenerProfile", {
    id: {
      type: DataTypes.UUID,
      allowNull: false,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    listenerId: {
      type: DataTypes.UUID,
      allowNull: false,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    nick_name: {
      type: DataTypes.STRING,
    },
    display_name: {
      type: DataTypes.STRING,
      allowNULL: false,
    },
    bank_name: {
      type: DataTypes.TEXT,
      allowNULL: false,
    },
    ifsc_code: {
      type: DataTypes.TEXT,
      allowNULL: false,
    },
    upi_id: {
      type: DataTypes.TEXT,
      allowNULL: false,
    },
    account_number: {
      type: DataTypes.BIGINT,
      allowNULL: false,
    },
    gender: {
      type: DataTypes.STRING,
      allowNULL: false,
    },
    age: {
      type: DataTypes.INTEGER,
      allowNULL: false,
    },
    topic: {
      type: DataTypes.JSON,
      allowNull: false,
    },

    service: {
      type: DataTypes.JSON,
      allowNULL: false,
    },
    languages: {
      type: DataTypes.JSON,
      allowNULL: false,
    },
    about: {
      type: DataTypes.TEXT,
      allowNULL: false,
    },
    call_availability_duration: {
      type: DataTypes.STRING,
      allowNULL: false,
    },
    dob: {
      type: DataTypes.DATE,
      allowNULL: false,
    },
    active_date: {
      type: DataTypes.DATE,
    },
    image: {
      type: DataTypes.STRING,
      allowNULL: false,
    },
    display_image: {
      type: DataTypes.STRING,
      allowNULL: false,
    },
    adhar_front: {
      type: DataTypes.STRING,
      allowNULL: false,
    },
    adhar_back: {
      type: DataTypes.STRING,
      allowNULL: false,
    },
    pancard: {
      type: DataTypes.STRING,
      allowNULL: false,
    },
    voice_charge: {
      type: DataTypes.NUMBER,
      allowNULL: false,
    },
    chat_charge: {
      type: DataTypes.NUMBER,
      allowNULL: false,
    },
    video_charge: {
      type: DataTypes.NUMBER,
      allowNULL: false,
    },
    total_feedbacks: { type: DataTypes.INTEGER, defaultValue: 0 },
    average_rating: { type: DataTypes.FLOAT, defaultValue: 0 },
    total_duration_minutes: { type: DataTypes.FLOAT, defaultValue: 0 },
  });

  return listenerProfile;
};
