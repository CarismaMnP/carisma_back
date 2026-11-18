const router=require('express').Router();
const service=require('./service');
const handle=fn=>async(req,res)=>{try{res.set('Cache-Control','private, no-store');res.json(await fn(req));}catch(e){res.status(e.status||500).json({message:e.status?e.message:'Unable to update tracking. Please try again.'});}};
router.get('/:id/tracking',handle(req=>service.list(req.params.id)));
router.post('/:id/tracking',handle(async req=>{const result=await service.add(req.user.id,req.params.id,req.body);require('./worker').drain();return result;}));
router.post('/:id/tracking/:shipmentId/retry',handle(async req=>{const result=await service.retry(req.params.id,req.params.shipmentId);require('./worker').drain();return result;}));
router.delete('/:id/tracking/:shipmentId',handle(req=>service.remove(req.params.id,req.params.shipmentId)));
module.exports=router;
