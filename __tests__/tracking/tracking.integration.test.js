jest.mock('../../utils/mailer',()=>({sendShipmentTracking:jest.fn(),sendVerificationCode:jest.fn()}));
jest.mock('../../integrations/carparts/transport',()=>({bridge:jest.fn(()=>{throw Error('No live Checkmate calls in tracking tests')})}));
const jwt=require('jsonwebtoken'),request=require('supertest');
const suite=process.env.CARPARTS_TEST_DB==='true'?describe:describe.skip;
suite('order tracking and durable email queue',()=>{
  let sequelize,m,app,service,worker,send;
  const number='012345678901';
  const auth=(id=3,role='ADMINISTRATOR')=>'Bearer '+jwt.sign({id,role},process.env.SECRET_KEY,{expiresIn:'1h'});
  const makeOrder=(extra={})=>m.Order.create({userId:1,mail:'order@example.invalid',state:'confirmed',sum:20,delivey_type:'ups',...extra});
  const post=(id,trackingNumber=number)=>request(app).post(`/api/admin/order/${id}/tracking`).set('Authorization',auth()).send({trackingNumber});
  beforeAll(async()=>{
    if(!/^carisma_sync_test_/.test(process.env.DB_NAME||''))throw Error('Isolated database required');
    ({sequelize}=require('../../db'));m=require('../../models/models');await sequelize.sync({force:true});
    await m.User.bulkCreate([{id:1,mail:'owner@example.invalid',role:'USER'},{id:2,mail:'other@example.invalid',role:'USER'},{id:3,mail:'admin@example.invalid',role:'ADMINISTRATOR'}]);
    service=require('../../integrations/tracking/service');worker=require('../../integrations/tracking/worker');
    jest.spyOn(worker,'drain').mockResolvedValue();send=require('../../utils/mailer').sendShipmentTracking;
    app=require('../../utils/server')();
  },30000);
  afterAll(async()=>{if(sequelize)await sequelize.close()});
  beforeEach(async()=>{send.mockReset();send.mockResolvedValue();await m.OrderShipment.destroy({where:{}});await m.Order.destroy({where:{}})});
  test('migration creates its own table transactionally and rolls back without changing orders',async()=>{
    const migration=require('../../migrations/20261118010000-order-shipment-tracking');const q=sequelize.getQueryInterface();
    const order=await makeOrder();await q.dropTable('order_shipments');await migration.up(q,require('sequelize'));
    await service.add(3,order.id,{trackingNumber:number});expect(await m.OrderShipment.count()).toBe(1);
    await migration.down(q);expect(await m.Order.count()).toBe(1);await migration.up(q,require('sequelize'));
  });
  test('admin-only API, malformed input, wrong order, and no customer writes',async()=>{
    const o=await makeOrder();
    expect((await request(app).post(`/api/admin/order/${o.id}/tracking`).send({trackingNumber:number})).status).toBe(401);
    expect((await request(app).post(`/api/admin/order/${o.id}/tracking`).set('Authorization',auth(1,'USER')).send({trackingNumber:number})).status).toBe(403);
    expect((await post('invalid')).status).toBe(404);
    expect((await post(o.id,'https://evil.test')).status).toBe(400);
    expect(await m.OrderShipment.count()).toBe(0);expect(send).not.toHaveBeenCalled();
  });
  test('multiple packages, concurrent duplicate adds, safe customer history and correct email recipient',async()=>{
    const o=await makeOrder();const before=o.toJSON();
    const [a,b]=await Promise.all([post(o.id,'0123 4567 8901'),post(o.id,number)]);
    expect(a.status).toBe(200);expect(b.status).toBe(200);expect(a.body.shipment.id).toBe(b.body.shipment.id);
    expect((await post(o.id,'123456789012')).status).toBe(200);expect(await m.OrderShipment.count()).toBe(2);
    await Promise.all([worker.deliverOne(),worker.deliverOne(),worker.deliverOne()]);expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toMatchObject({email:'order@example.invalid',orderId:o.id});
    await worker.deliverOne();await post(o.id,number);expect(send).toHaveBeenCalledTimes(2);
    const history=await request(app).get('/api/public/order/history').set('Authorization',auth(1,'USER'));
    expect(history.status).toBe(200);expect(history.body.count).toBe(1);expect(history.body.rows[0].shipments).toHaveLength(2);
    expect(history.body.rows[0].shipments[0]).toMatchObject({carrier:'FedEx',trackingNumber:number});
    expect(JSON.stringify(history.body)).not.toContain('emailTo');expect(JSON.stringify(history.body)).not.toContain('order@example.invalid');
    const other=await request(app).get('/api/public/order/history').set('Authorization',auth(2,'USER'));expect(other.body.rows).toHaveLength(0);
    await o.reload();expect(o.toJSON()).toEqual(before);expect(require('../../integrations/carparts/transport').bridge).not.toHaveBeenCalled();
  });
  test.each([{state:'processing'},{state:'canceled'},{state:'refunded'},{delivey_type:'pickup'},{isIntegrationTest:true}])('rejects ineligible orders %j',async extra=>{
    const o=await makeOrder(extra);expect((await post(o.id)).status).toBe(409);expect(await m.OrderShipment.count()).toBe(0);
  });
  test('email failure persists, retries survive subsequent queue runs, permanent failure is visible and manually retryable',async()=>{
    const o=await makeOrder();const r=await post(o.id);const id=r.body.shipment.id;
    send.mockRejectedValue(Object.assign(Error('sensitive SMTP text'),{code:'ETIMEDOUT'}));
    for(let i=1;i<=5;i++){
      await m.OrderShipment.update({emailNextAttemptAt:new Date(0)},{where:{id}});await worker.deliverOne();
      const row=await m.OrderShipment.findByPk(id);expect(row.emailAttempts).toBe(i);expect(row.emailError).not.toContain('sensitive');
      expect(row.emailState).toBe(i===5?'failed':'retrying');
      expect(await worker.deliverOne()).toBe(false);
    }
    send.mockResolvedValue();await service.retry(o.id,id);await worker.deliverOne();
    expect((await m.OrderShipment.findByPk(id)).emailState).toBe('sent');
    await service.retry(o.id,id);await worker.deliverOne();expect(send).toHaveBeenCalledTimes(6);
  });
  test('removal is scoped to the order, suppresses pending mail, hides tracking from profile',async()=>{
    const o=await makeOrder(),other=await makeOrder();const result=await post(o.id),id=result.body.shipment.id;
    await expect(service.remove(other.id,id)).rejects.toMatchObject({status:404});
    await service.remove(o.id,id);await service.remove(o.id,id);expect(await worker.deliverOne()).toBe(false);expect(send).not.toHaveBeenCalled();
    expect((await service.list(o.id)).shipments).toHaveLength(0);
    const history=await require('../../integrations/carparts/checkout').history(1,1);expect(history.rows.every(x=>x.shipments.length===0)).toBe(true);
    await service.add(3,o.id,{trackingNumber:number});await worker.deliverOne();expect(send).toHaveBeenCalledTimes(1);
  });
  test('does not mail an order that was canceled after adding tracking',async()=>{
    const o=await makeOrder();const r=await post(o.id);await o.update({state:'canceled'});await worker.deliverOne();
    expect(send).not.toHaveBeenCalled();expect((await m.OrderShipment.findByPk(r.body.shipment.id)).emailState).toBe('failed');
  });
  test('uses owner email only if order email missing; refuses an invalid recipient',async()=>{
    const o=await makeOrder({mail:null});expect((await post(o.id)).body.shipment.emailTo).toBe('owner@example.invalid');
    const bad=await makeOrder({mail:'one@example.invalid,other@example.invalid'});expect((await post(bad.id)).status).toBe(409);
  });
});
