module.exports = (sequelize, DataTypes) => {
  const Salary = sequelize.define(
    "salary",
    {
      id: {
        type: DataTypes.UUID,
        allowNull: false,
        primaryKey: true,
        defaultValue: DataTypes.UUIDV4,
      },
      listener_id: {
        type: DataTypes.UUID,
        allowNull: false,
      },
      transaction_id: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      payout_amount: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      transaction_date: {
        type: DataTypes.DATE,
      },
      call_time: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      call_amount: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
      chat_time: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      chat_amount: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
      v_call_time: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      v_call_amount: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
      tax: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      tax_amount: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
      gift_amount: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
      violation_penalty: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
      missed_session_penalty: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
      leave_penalty: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
      previous_salary: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
      email: {
        type: DataTypes.STRING,
      },
      bank_account_number: {
        type: DataTypes.STRING,
      },
      neft: {
        type: DataTypes.STRING,
      },
      upi: {
        type: DataTypes.STRING,
      },
      month: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      status: {
        type: DataTypes.STRING,
      },
      net_payout_amount: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0.0,
      },
    },
    {
      indexes: [
        {
          unique: true,
          fields: ["listener_id", "month"],
          name: "unique_listener_month",
        },
      ],
      timestamps: true,
    }
  );

  return Salary;
};
