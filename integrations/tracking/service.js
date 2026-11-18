const {sequelize} = require('../../db');
const {Order,User,OrderShipment} = require('../../models/models');
const fail = (status,message) => Object.assign(new Error(message),{status});
const uuid = value => {if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value||''))throw fail(404,'Order or shipment not found');return value;};

function normalizeNumber(value) {
  if(typeof value!=='string'||value.length>200)throw fail(400,'Enter a FedEx tracking number (10–22 digits).');
  const number=value.replace(/[\s-]/g,'');
  if(!/^\d{10,22}$/.test(number))throw fail(400,'Enter the FedEx tracking number only (10–22 digits), not a URL.');
  return number;
}
const trackingUrl = number => 'https://www.fedex.com/fedextrack/?trknbr='+encodeURIComponent(normalizeNumber(number));
const customerView = shipment => ({id:shipment.id,carrier:'FedEx',trackingNumber:shipment.trackingNumber,trackingUrl:trackingUrl(shipment.trackingNumber),createdAt:shipment.createdAt});
const adminView = shipment => ({...customerView(shipment),emailTo:shipment.emailTo,emailState:shipment.emailState,emailSentAt:shipment.emailSentAt,emailError:shipment.emailError});
function unavailableReason(order) {
  if(order.isIntegrationTest)return 'Tracking emails are disabled for integration test orders.';
  if(order.delivey_type==='pickup')return 'This order is for self-pickup.';
  if(!['paid','confirmed','delivery','shipped','delivered','completed','partially_refunded'].includes(order.state))return 'Add tracking after the order has been paid.';
  return null;
}
async function list(orderId) {
  const order=await Order.findByPk(uuid(orderId));
  if(!order)throw fail(404,'Order not found');
  const rows=await OrderShipment.findAll({where:{orderId,removedAt:null},order:[['createdAt','ASC'],['id','ASC']]});
  return {shipments:rows.map(adminView),unavailableReason:unavailableReason(order)};
}
async function add(adminId,orderId,body={}) {
  uuid(orderId);const trackingNumber=normalizeNumber(body.trackingNumber);
  return sequelize.transaction(async transaction => {
    const order=await Order.findByPk(orderId,{transaction,lock:transaction.LOCK.UPDATE});
    if(!order)throw fail(404,'Order not found');
    const reason=unavailableReason(order);if(reason)throw fail(409,reason);
    const existing=await OrderShipment.findOne({where:{orderId,trackingNumber},transaction,lock:transaction.LOCK.UPDATE});
    if(existing){
      if(existing.removedAt)await existing.update({removedAt:null},{transaction});
      return {shipment:adminView(existing),existing:true};
    }
    if(await OrderShipment.count({where:{orderId,removedAt:null},transaction})>=30)throw fail(400,'An order can have up to 30 tracking numbers.');
    const owner=await User.findByPk(order.userId,{transaction});
    const emailTo=(order.mail||owner?.mail||'').trim();
    if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(emailTo))throw fail(409,'The order has no valid customer email address.');
    const shipment=await OrderShipment.create({orderId,trackingNumber,createdBy:adminId,emailTo},{transaction});
    return {shipment:adminView(shipment),existing:false};
  });
}
async function remove(orderId,id) {
  uuid(orderId);uuid(id);
  const [count]=await OrderShipment.update({removedAt:new Date()},{where:{id,orderId,removedAt:null}});
  if(!count&&!await OrderShipment.findOne({where:{id,orderId}}))throw fail(404,'Shipment not found');
  return {removed:true};
}
async function retry(orderId,id) {
  uuid(orderId);uuid(id);
  return sequelize.transaction(async transaction=>{
    const order=await Order.findByPk(orderId,{transaction,lock:transaction.LOCK.UPDATE});
    if(!order)throw fail(404,'Order not found');
    const reason=unavailableReason(order);if(reason)throw fail(409,reason);
    const shipment=await OrderShipment.findOne({where:{id,orderId,removedAt:null},transaction,lock:transaction.LOCK.UPDATE});
    if(!shipment)throw fail(404,'Shipment not found');
    if(shipment.emailState==='failed')await shipment.update({emailState:'pending',emailAttempts:0,emailNextAttemptAt:new Date(),emailError:null},{transaction});
    return {shipment:adminView(shipment)};
  });
}
module.exports={normalizeNumber,trackingUrl,customerView,adminView,unavailableReason,list,add,remove,retry};
