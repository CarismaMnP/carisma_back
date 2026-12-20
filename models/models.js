const { sequelize } = require('../db');
const { DataTypes } = require('sequelize');

const User = sequelize.define('user', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING, unique: false, allowNull: true, defaultValue: '' },
  mail: { type: DataTypes.STRING, unique: true, allowNull: true },
  emailLoginCode: { type: DataTypes.STRING, unique: false, allowNull: true },
  emailLoginCodeExpiry: { type: DataTypes.DATE, unique: false, allowNull: true },
  phone: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  password: { type: DataTypes.STRING, allowNull: true },
  role: { type: DataTypes.STRING, defaultValue: 'USER', allowNull: false },
  prevCodeDatetime: { type: DataTypes.DATE, allowNull: true },
  wrongRecoveryCodeAttempts: { type: DataTypes.INTEGER, defaultValue: 0, allowNull: true },
  recoveryCode: { type: DataTypes.STRING, unique: false, allowNull: true, defaultValue: '' },
  category: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: 'Basic' },
  purchasingAs: {type: DataTypes.STRING(20), allowNull: true},
  discount: { type: DataTypes.INTEGER, defaultValue: 0, allowNull: true },
  total: { type: DataTypes.INTEGER, defaultValue: 0, allowNull: true },
  smsCode: { type: DataTypes.SMALLINT, allowNull: true },
  resaleTaxExempt: {type:DataTypes.BOOLEAN,allowNull:false,defaultValue:false},
  resaleCertificateId: DataTypes.UUID,
});

const Category = sequelize.define('category', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  link: { type: DataTypes.STRING, unique: true, allowNull: false, defaultValue: '' },
  description: { type: DataTypes.TEXT, unique: true, allowNull: false, defaultValue: '' },
  parentId: { type: DataTypes.INTEGER, unique: false, allowNull: true },
  imageUrl: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  horizontalImageUrl: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  previewUrl: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  isDeleted: { type: DataTypes.BOOLEAN, unique: false, defaultValue: false },
});

const Arrival = sequelize.define('arrival', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  model: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
  body: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
  year: { type: DataTypes.INTEGER, allowNull: false },
  imageURL: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
}, {
});

const BlockData = sequelize.define('blockData', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  data: { type: DataTypes.JSON, unique: false, allowNull: false, defaultValue: '' },
});

const Product = sequelize.define('product', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  description: { type: DataTypes.TEXT, unique: false, allowNull: false, defaultValue: '' },
  link: { type: DataTypes.STRING, unique: true, allowNull: false, defaultValue: '' },
  images: { type: DataTypes.JSON, unique: false, allowNull: false, get: require('../integrations/photos/urls').productImages },
  price: { type: DataTypes.FLOAT, unique: false, allowNull: false, defaultValue: 0 },
  old_price: { type: DataTypes.FLOAT, unique: false, allowNull: false, defaultValue: 0 },
  // categoryId: { type: DataTypes.INTEGER, unique: false, allowNull: true },
  count: { type: DataTypes.INTEGER, unique: false, defaultValue: 0 },
  isManual: { type: DataTypes.BOOLEAN, unique: false, allowNull: false, defaultValue: false },

  about: { type: DataTypes.TEXT, unique: false, allowNull: false, defaultValue: '' },
  // recipe: { type: DataTypes.JSON, unique: false, allowNull: true },

  // weight: { type: DataTypes.INTEGER, unique: false, allowNull: true },
  // variation: { type: DataTypes.ARRAY(DataTypes.STRING) },
  // processing: { type: DataTypes.ARRAY(DataTypes.STRING) },
  // fermentation: { type: DataTypes.ARRAY(DataTypes.STRING) },
  // region: { type: DataTypes.STRING, allowNull: true },
  // farmer: { type: DataTypes.STRING, allowNull: true },
  // keyDescriptor: { type: DataTypes.STRING, allowNull: true },
  additionalFields: { type: DataTypes.JSON, unique: false, allowNull: false, defaultValue: '' },
  // selector: { type: DataTypes.JSON, unique: false, allowNull: false, defaultValue: '' },

  // brightness: { type: DataTypes.INTEGER, unique: false, defaultValue: 5 },

  isDeleted: { type: DataTypes.BOOLEAN, unique: false, defaultValue: false },

  source: {type: DataTypes.STRING, allowNull: false, defaultValue: 'manual'},
  carpartsGuid: {type: DataTypes.STRING(36), unique: true},
  carpartsInventoryId: DataTypes.STRING,
  carpartsTag: DataTypes.STRING,
  carpartsPriceCents: DataTypes.INTEGER,
  priceOverrideCents: DataTypes.INTEGER,
  carpartsHash: DataTypes.STRING(64),
  carpartsData: DataTypes.JSONB,
  carpartsPartCode: DataTypes.STRING(16),
  freightCategoryCode: DataTypes.STRING(16),
  parcelPackage: DataTypes.JSONB,
  sourceCount: DataTypes.INTEGER,
  sourceMissing: {type: DataTypes.BOOLEAN, defaultValue: false},
  websiteSold: {type: DataTypes.BOOLEAN, defaultValue: false},
  adminHidden: {type: DataTypes.BOOLEAN, defaultValue: false},
  imagesHash: DataTypes.STRING(64),
  // Legacy fields remain for stable product URLs and compatibility with deployed clients.
  ebayItemId: { type: DataTypes.STRING, unique: true, allowNull: true },
  ebayLegacyId: { type: DataTypes.STRING, unique: true, allowNull: true },
  ebayStock: { type: DataTypes.INTEGER, unique: false, allowNull: true, defaultValue: 0 },
  ebayVin: { type: DataTypes.STRING, unique: false, allowNull: true },
  ebayVehicleInfo: { type: DataTypes.STRING, unique: false, allowNull: true },
  ebayAlsoFits: { type: DataTypes.JSON, unique: false, allowNull: true },
  ebayAlsoFitsRaw: { type: DataTypes.TEXT, unique: false, allowNull: true },
  ebayYear: { type: DataTypes.STRING, unique: false, allowNull: true },
  ebayModel: { type: DataTypes.STRING, unique: false, allowNull: true },
  ebayAdditionalNotes: { type: DataTypes.TEXT, unique: false, allowNull: true },
  ebayCategoryId: { type: DataTypes.STRING, unique: false, allowNull: true },
  ebayCategoryPath: { type: DataTypes.JSON, unique: false, allowNull: true },
  ebayCategory: { type: DataTypes.STRING, unique: false, allowNull: true },
  make: { type: DataTypes.STRING, unique: false, allowNull: true },
});

const Order = sequelize.define('order', {
  resaleRequested: {type:DataTypes.BOOLEAN,allowNull:false,defaultValue:false},
  resaleTaxExempt: {type:DataTypes.BOOLEAN,allowNull:false,defaultValue:false},
  resaleSnapshot: DataTypes.JSONB,
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  state: { type: DataTypes.STRING, allowNull: false },
  sum: { type: DataTypes.FLOAT, allowNull: false },
  tax: { type: DataTypes.FLOAT, allowNull: true, defaultValue: 0 },
  total: { type: DataTypes.FLOAT, allowNull: true, defaultValue: 0 },
  promoCode: DataTypes.STRING(40),
  promoId: DataTypes.UUID,
  discountCents: {type: DataTypes.INTEGER,allowNull:false,defaultValue:0},
  fullName: { type: DataTypes.STRING, allowNull: true },
  phone: { type: DataTypes.STRING, allowNull: true },
  mail: { type: DataTypes.STRING, allowNull: true },
  delivey_type: { type: DataTypes.STRING, allowNull: true },
  country: { type: DataTypes.STRING, allowNull: true },
  city: { type: DataTypes.STRING, allowNull: true },
  zip_code: { type: DataTypes.STRING, allowNull: true },
  addressState: { type: DataTypes.STRING, allowNull: true },
  address_line_1: { type: DataTypes.STRING, allowNull: true },
  address_line_2: { type: DataTypes.STRING, allowNull: true },
  delivery_instructions: { type: DataTypes.STRING, allowNull: true },
  stripePaymentIntentId: { type: DataTypes.STRING, allowNull: true },
  stripeRefundedCents: {type:DataTypes.INTEGER,allowNull:false,defaultValue:0},
  stripeRefundUpdatedAt: DataTypes.DATE,
  checkoutSessionId: DataTypes.STRING,
  checkoutExpiresAt: DataTypes.DATE,
  stockReservedAt: DataTypes.DATE,
  reservationExpiresAt: DataTypes.DATE,
  stockReleasedAt: DataTypes.DATE,
  stockAppliedAt: DataTypes.DATE,
  paidAt: DataTypes.DATE,
  paidLive: {type: DataTypes.BOOLEAN, defaultValue: false},
  isIntegrationTest: {type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false},
  shippingAmount: {type: DataTypes.DECIMAL(12, 2), defaultValue: 0},
  billingAddress: DataTypes.JSONB,
  shippingAddress: DataTypes.JSONB,
  freightQuoteId: DataTypes.UUID,
  parcelQuoteId: DataTypes.UUID,
  parcelSnapshot: DataTypes.JSONB,
  freightSnapshot: DataTypes.JSONB,
  freightAddress: DataTypes.JSONB,
  shippingExpectedCents: DataTypes.INTEGER,
  stripeCustomerId: DataTypes.STRING,
  shippingReview: DataTypes.STRING,
  checkmatePayload: DataTypes.JSONB,
  checkmateWorkOrder: DataTypes.STRING,
  checkmateInvoice: DataTypes.STRING,
});

const OrderProduct = sequelize.define('orderProduct', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  orderId: { type: DataTypes.UUID, allowNull: false },
  productId: { type: DataTypes.INTEGER, allowNull: false },
  count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  selectorValue: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
  unitPriceCents: DataTypes.INTEGER,
  discountCents: {type: DataTypes.INTEGER,allowNull:false,defaultValue:0},
  productSnapshot: DataTypes.JSONB,
});

const CartProduct = sequelize.define('cartProduct', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  session: { type: DataTypes.UUID, allowNull: true },
  userId: { type: DataTypes.INTEGER, allowNull: true },
  productId: { type: DataTypes.INTEGER, allowNull: false },
  count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  selectorValue: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
});

const RecipeCategory = sequelize.define('recipeCategory', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.TEXT, unique: false, allowNull: false },
  description: { type: DataTypes.TEXT, unique: false, allowNull: false },
  imageUrl: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  previewUrl: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },

  isDeleted: { type: DataTypes.BOOLEAN, unique: false, defaultValue: false },
});

const Recipe = sequelize.define('recipe', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  link: { type: DataTypes.STRING, unique: true, allowNull: false, defaultValue: '' },
  imageUrl: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  description: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  recipeCategoryId: { type: DataTypes.INTEGER, allowNull: false },
  name: { type: DataTypes.TEXT, unique: false, allowNull: false },
  steps: { type: DataTypes.JSON, unique: false, allowNull: false },
  productId: { type: DataTypes.INTEGER, allowNull: true },

  isDeleted: { type: DataTypes.BOOLEAN, unique: false, defaultValue: false },
});

const Promotion = sequelize.define('promotion', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  imageUrl: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  description: { type: DataTypes.STRING, unique: false, allowNull: false, defaultValue: '' },
  name: { type: DataTypes.TEXT, unique: false, allowNull: false },
  dateFrom: { type: DataTypes.DATE, unique: false, allowNull: false },
  dateTo: { type: DataTypes.DATE, unique: false, allowNull: false },

  isDeleted: { type: DataTypes.BOOLEAN, unique: false, defaultValue: false },
});

const Session = sequelize.define('session', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
    allowNull: false
  },
  userId: { type: DataTypes.INTEGER, unique: false, allowNull: true }
});

const PartRequest = sequelize.define('partRequest', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  make: { type: DataTypes.STRING, allowNull: true, defaultValue: '' },
  model: { type: DataTypes.STRING, allowNull: true, defaultValue: '' },
  generation: { type: DataTypes.STRING, allowNull: true, defaultValue: '' },
  email: { type: DataTypes.STRING, allowNull: false },
  partDescription: { type: DataTypes.TEXT, allowNull: true, defaultValue: '' },
  isUnread: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  tableName: 'part_requests',
});

const ClientMessageRequest = sequelize.define('clientMessageRequest', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  name: { type: DataTypes.STRING, allowNull: false },
  mail: { type: DataTypes.STRING, allowNull: false },
  message: { type: DataTypes.TEXT, allowNull: false },
  isUnread: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  tableName: 'client_message_requests',
});

Product.belongsTo(Category)
Category.hasMany(Product);

Category.belongsTo(Category, {
  as: 'parentCategory',
  foreignKey: 'parentId'
});

Session.belongsTo(User)
User.hasMany(Session);

Order.belongsTo(User)
User.hasMany(Order);

OrderProduct.belongsTo(Product)
Product.hasMany(OrderProduct);
OrderProduct.belongsTo(Order)
Order.hasMany(OrderProduct);

CartProduct.belongsTo(Product)
Product.hasMany(CartProduct);
CartProduct.belongsTo(User)
User.hasMany(CartProduct);

Recipe.belongsTo(Product)
Product.hasMany(Recipe);
Recipe.belongsTo(RecipeCategory)
RecipeCategory.hasMany(Recipe);

const carpartsModels = require('../integrations/carparts/models')(sequelize);
carpartsModels.CarpartsJob.belongsTo(Order, {foreignKey: 'orderId', constraints: false});

const resaleModels=require('../integrations/resale/models')(sequelize);
resaleModels.ResaleApplication.belongsTo(User,{foreignKey:'userId'});

const refundModels=require('../integrations/refunds/models')(sequelize);
refundModels.RefundRequest.belongsTo(Order,{foreignKey:'orderId'});
refundModels.RefundRequest.belongsTo(User,{foreignKey:'userId'});
Order.hasOne(refundModels.RefundRequest,{foreignKey:'orderId'});

const trackingModels=require('../integrations/tracking/models')(sequelize);
trackingModels.OrderShipment.belongsTo(Order,{foreignKey:'orderId'});
Order.hasMany(trackingModels.OrderShipment,{foreignKey:'orderId',as:'shipments'});

module.exports = {
  ...trackingModels,
  ...refundModels,
  ...resaleModels,
  ...carpartsModels,
  ...require('../integrations/pricing/models')(sequelize),
  ...require('../integrations/freight/models')(sequelize),
  ...require('../integrations/parcel/models')(sequelize),
  User,
  Category,
  Product,
  Order,
  OrderProduct,
  CartProduct,
  Recipe,
  RecipeCategory,
  Session,
  BlockData,
  Promotion,
  Arrival,
  PartRequest,
  ClientMessageRequest
};
