'use strict';
module.exports = {
  async up(q,S) {await q.sequelize.transaction(async transaction => {
    await q.createTable('order_shipments', {
      id: {type:S.UUID, primaryKey:true, allowNull:false},
      orderId: {type:S.UUID, allowNull:false, references:{model:'orders',key:'id'}, onDelete:'CASCADE'},
      trackingNumber: {type:S.STRING(22), allowNull:false},
      createdBy: {type:S.INTEGER, allowNull:false}, removedAt:S.DATE,
      emailTo: {type:S.STRING, allowNull:false},
      emailState: {type:S.STRING(20), allowNull:false, defaultValue:'pending'},
      emailAttempts: {type:S.INTEGER, allowNull:false, defaultValue:0},
      emailNextAttemptAt: {type:S.DATE, allowNull:false}, emailSentAt:S.DATE, emailError:S.STRING,
      createdAt: {type:S.DATE, allowNull:false}, updatedAt: {type:S.DATE, allowNull:false},
    }, {transaction});
    await q.addIndex('order_shipments',['orderId','trackingNumber'],{unique:true,name:'order_shipments_order_number',transaction});
    await q.addIndex('order_shipments',['emailState','emailNextAttemptAt'],{name:'order_shipments_email_queue',transaction});
    await q.sequelize.query("ALTER TABLE order_shipments ADD CONSTRAINT order_shipments_email_state CHECK (\"emailState\" IN ('pending','retrying','sent','failed'))",{transaction});
  });},
  async down(q) {await q.dropTable('order_shipments');},
};
