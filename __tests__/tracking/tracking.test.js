jest.mock('../../db',()=>({sequelize:{}}));
jest.mock('../../models/models',()=>({}));
jest.mock('nodemailer',()=>({createTransport:jest.fn(()=>({sendMail:jest.fn()}))}));
const {normalizeNumber,trackingUrl}=require('../../integrations/tracking/service');
const mailer=require('../../utils/mailer');
const smtp=require('nodemailer').createTransport.mock.results[0].value;
test('preserves leading zeroes, accepts label spacing, constructs only a FedEx URL',()=>{
  expect(normalizeNumber(' 0123 4567-8901 ')).toBe('012345678901');
  expect(trackingUrl('012345678901')).toBe('https://www.fedex.com/fedextrack/?trknbr=012345678901');
  for(const value of ['https://evil.test/123456789012','1234','1'.repeat(23),'12345678901<script>',123456789012,null])expect(()=>normalizeNumber(value)).toThrow();
});
test('Carisma HTML and plain text contain the right tracking and order, escape customer text',async()=>{
  smtp.sendMail.mockResolvedValueOnce({accepted:['customer@example.invalid'],rejected:[]});
  await mailer.sendShipmentTracking({email:'customer@example.invalid',orderId:'order-123',fullName:'<img src=x onerror=alert(1)>',trackingNumber:'012345678901',shipmentId:'shipment-123'});
  const m=smtp.sendMail.mock.calls.at(-1)[0];
  expect(m.from).toContain('CARisma M&P');expect(m.replyTo).toBe('info@carismamp.com');
  expect(m.to).toBe('customer@example.invalid');expect(m.messageId).toBe('<shipment-shipment-123@mailer.carismamp.com>');
  expect(m.html).not.toContain('<img');expect(m.html).toContain('&lt;img');
  expect(m.html).toContain('https://www.fedex.com/fedextrack/?trknbr=012345678901');expect(m.text).toContain('order-123');
  expect(m.text).toContain('https://carismamp.com/profile');
});
test('SMTP refusal is not marked as sent',async()=>{
  smtp.sendMail.mockResolvedValueOnce({accepted:[],rejected:['customer@example.invalid']});
  await expect(mailer.sendShipmentTracking({email:'customer@example.invalid',orderId:'order',trackingNumber:'012345678901',shipmentId:'shipment'})).rejects.toMatchObject({code:'RECIPIENT_REJECTED'});
});
