const {Op}=require('sequelize');
const {sequelize}=require('../../db');
const {OrderShipment,Order}=require('../../models/models');
const {unavailableReason}=require('./service');
const {sendShipmentTracking}=require('../../utils/mailer');
// The database row is the durable mail queue. SKIP LOCKED permits multiple API
// processes without duplicate concurrent sends; removal waits for an active send.
async function deliverOne() {
  return sequelize.transaction(async transaction=>{
    const shipment=await OrderShipment.findOne({where:{removedAt:null,emailState:{[Op.in]:['pending','retrying']},emailNextAttemptAt:{[Op.lte]:new Date()}},
      order:[['emailNextAttemptAt','ASC']],transaction,lock:transaction.LOCK.UPDATE,skipLocked:true});
    if(!shipment)return false;
    const order=await Order.findByPk(shipment.orderId,{transaction});
    if(!order||unavailableReason(order)) {
      await shipment.update({emailState:'failed',emailError:'Order is no longer eligible for a tracking notification.'},{transaction});return true;
    }
    const attempts=shipment.emailAttempts+1;
    try {
      await sendShipmentTracking({email:shipment.emailTo,orderId:order.id,fullName:order.fullName,trackingNumber:shipment.trackingNumber,shipmentId:shipment.id});
      await shipment.update({emailState:'sent',emailSentAt:new Date(),emailAttempts:attempts,emailError:null},{transaction});
    } catch(error) {
      // Do not persist/log SMTP credentials, message bodies or recipient details.
      const code=/^[A-Z0-9_]{1,32}$/.test(error.code||'')?error.code:'SEND_FAILED';
      await shipment.update({emailState:attempts>=5?'failed':'retrying',emailAttempts:attempts,
        emailNextAttemptAt:new Date(Date.now()+[60000,300000,900000,3600000,3600000][Math.min(attempts-1,4)]),
        emailError:`Email could not be sent (${code}).`},{transaction});
      console.error('[tracking] Email attempt failed',{shipmentId:shipment.id,code});
    }
    return true;
  });
}
let running=null;
function drain() {
  if(running)return running;
  running=(async()=>{for(let i=0;i<10;i++){if(!await deliverOne())break;}})().catch(()=>console.error('[tracking] Queue processing failed')).finally(()=>{running=null});
  return running;
}
function start(){const timer=setInterval(drain,15000);timer.unref();drain();return async()=>{clearInterval(timer);if(running)await running;};}
module.exports={deliverOne,drain,start};
