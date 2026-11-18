const {DataTypes} = require('sequelize');
module.exports = sequelize => ({OrderShipment: sequelize.define('orderShipment', {
  id: {type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4},
  orderId: {type: DataTypes.UUID, allowNull: false},
  trackingNumber: {type: DataTypes.STRING(22), allowNull: false},
  createdBy: {type: DataTypes.INTEGER, allowNull: false},
  removedAt: DataTypes.DATE,
  emailTo: {type: DataTypes.STRING, allowNull: false},
  emailState: {type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pending'},
  emailAttempts: {type: DataTypes.INTEGER, allowNull: false, defaultValue: 0},
  emailNextAttemptAt: {type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW},
  emailSentAt: DataTypes.DATE,
  emailError: DataTypes.STRING,
}, {tableName: 'order_shipments', indexes: [{unique: true, fields: ['orderId', 'trackingNumber']} ]})});
