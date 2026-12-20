const express = require('express')
const cors = require('cors')
const router = require('../routes/index')
const errorHandler = require('../middleware/ErrorHandlingMiddleware')
const fileUpload = require('express-fileupload')

module.exports = function createServer() {
    const app = express()
    app.use(cors({
        // origin: ['https://admin.docly.ru', 'https://docly.ru', 'http://localhost:3000', 'http://localhost:3030'],
        origin: '*',
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    }));
    app.get('/api/public/catalog-photo/:id', require('../integrations/photos/route').photoRoute());
    app.get('/api/public/manual-photo/:product/:id', require('../integrations/photos/route').manualPhoto);
    app.get('/api/public/upload-photo/:id', require('../integrations/photos/uploads').uploadPhoto);
    const generalUpload=fileUpload({});
    // Resale uploads are authenticated and size-limited by their own router.
    app.use((req,res,next)=>/^\/api\/public\/user\/resale(?:\/|$)/.test(req.path)?next():generalUpload(req,res,next));
    app.use('/static', express.static(__dirname + '/public'));
    app.use(express.static('files'));

    // Stripe webhook requires raw body for signature verification
    app.use('/api/public/stripe-webhook', express.raw({ type: 'application/json' }));

    app.use(express.json())
    app.use('/api', router)
    app.use(errorHandler)
    return app
}