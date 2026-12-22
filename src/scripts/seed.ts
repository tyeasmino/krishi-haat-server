/**
 * Idempotent demo seed for KrishiHaat.
 * Run with: npm run seed
 *
 * Guarantees the live site has 8+ active crops, 2 verified operators,
 * 10+ batches (open, sold out, dispatched, delivered) and paid orders.
 * Never overwrites existing account passwords.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import { hashPassword } from "better-auth/crypto";
import { client, db, connectToMongoDB, disconnectFromMongoDB } from "../config/db.ts";

// Matches the client's quick demo login buttons. Existing account passwords
// are never overwritten by this script.
const DEMO_PASSWORD = "Abcd1234";
const IMG = {
  mango: "https://images.unsplash.com/photo-1553279768-865429fa0078?w=900",
  mangoAlt: "https://images.unsplash.com/photo-1605027990121-cbae9e0642df?w=900",
  rice: "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=900",
  honey: "https://images.unsplash.com/photo-1587049352851-8d4e89133924?w=900",
  fruits: "https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=900",
  veg: "https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?w=900",
  fish: "https://images.unsplash.com/photo-1565680018434-b513d5e5fd47?w=900",
  spice: "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=900",
  onion: "https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=900",
};

const CROPS = [
  { name: "Himsagar Mango", category: "Fruit", image: IMG.mango, season: "May to July", description: "Sweet, aromatic mango from Rajshahi. Best eaten ripe." },
  { name: "Gopalbhog Mango", category: "Fruit", image: IMG.mangoAlt, season: "June to August", description: "Juicy, fibreless mango prized for its balanced sweetness." },
  { name: "Sylhet Lychee", category: "Fruit", image: IMG.fruits, season: "May to June", description: "Fresh, fragrant lychee harvested from Sylhet orchards." },
  { name: "Boro Rice", category: "Rice & Grain", image: IMG.rice, season: "November to April", description: "Long-grain winter rice grown in the delta region." },
  { name: "Chinigura Aromatic Rice", category: "Rice & Grain", image: IMG.rice, season: "November to January", description: "Fine-grained aromatic rice for pulao and biryani." },
  { name: "Sundarbans Honey", category: "Honey & Dairy", image: IMG.honey, season: "October to December", description: "Raw forest honey collected from the Sundarbans." },
  { name: "Country Vegetable Basket", category: "Vegetable", image: IMG.veg, season: "Year round", description: "Seasonal homegrown vegetables from cooperative farms." },
  { name: "Red Onion", category: "Vegetable", image: IMG.onion, season: "March to May", description: "Firm, flavorful red onions stored for long shelf life." },
  { name: "Padma River Hilsa", category: "Fish", image: IMG.fish, season: "September to November", description: "Silver hilsa caught fresh from the Padma river." },
  { name: "Green Cardamom", category: "Spice", image: IMG.spice, season: "August to October", description: "Aromatic green cardamom pods, hand-sorted and dried." },
];

const USERS = [
  { name: "Admin", email: "admin@gmail.com", role: "admin", district: "Dhaka", phone: "01700000001", address: "Dhanmondi, Dhaka", farmName: undefined, isVerified: true },
  { name: "Operator 1", email: "operator1@gmail.com", role: "operator", district: "Rajshahi", phone: "01700000002", address: "Boalia, Rajshahi", farmName: "Barind Mango Growers", isVerified: true },
  { name: "Green Valley Growers", email: "operator2@gmail.com", role: "operator", district: "Sylhet", phone: "01700000003", address: "Zindabazar, Sylhet", farmName: "Green Valley Growers", isVerified: true },
  { name: "Buyer 1", email: "buyer1@gmail.com", role: "user", district: "Dhaka", phone: "01700000004", address: "Gulshan 2, Dhaka", farmName: undefined, isVerified: true },
];

function daysFromNow(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

type BatchSeed = {
  key: string;
  crop: string;
  title: string;
  district: string;
  harvestInDays: number;
  totalKg: number;
  soldKg: number;
  pricePerKg: number;
  minOrderKg: number;
  deliveryCharge: number;
  status: "open" | "dispatched" | "delivered";
  operatorEmail: string;
};

const BATCHES: BatchSeed[] = [
  { key: "seed-sylhet-lychee", crop: "Sylhet Lychee", title: "Sylhet Lychee, first picking", district: "Sylhet", harvestInDays: 9, totalKg: 600, soldKg: 40, pricePerKg: 180, minOrderKg: 5, deliveryCharge: 80, status: "open", operatorEmail: "operator2@gmail.com" },
  { key: "seed-gopalbhog", crop: "Gopalbhog Mango", title: "Gopalbhog Mango, orchard fresh", district: "Rajshahi", harvestInDays: 12, totalKg: 1200, soldKg: 100, pricePerKg: 145, minOrderKg: 10, deliveryCharge: 60, status: "open", operatorEmail: "operator1@gmail.com" },
  { key: "seed-chinigura", crop: "Chinigura Aromatic Rice", title: "Chinigura Rice, new crop", district: "Naogaon", harvestInDays: 18, totalKg: 2000, soldKg: 60, pricePerKg: 95, minOrderKg: 10, deliveryCharge: 90, status: "open", operatorEmail: "operator1@gmail.com" },
  { key: "seed-sundarbans-honey", crop: "Sundarbans Honey", title: "Raw Sundarbans Forest Honey", district: "Khulna", harvestInDays: 14, totalKg: 300, soldKg: 25, pricePerKg: 650, minOrderKg: 2, deliveryCharge: 70, status: "open", operatorEmail: "operator2@gmail.com" },
  { key: "seed-veg-basket", crop: "Country Vegetable Basket", title: "Country Vegetable Weekly Basket", district: "Sylhet", harvestInDays: 6, totalKg: 500, soldKg: 80, pricePerKg: 55, minOrderKg: 5, deliveryCharge: 50, status: "open", operatorEmail: "operator2@gmail.com" },
  { key: "seed-red-onion", crop: "Red Onion", title: "Faridpur Red Onion, sorted", district: "Faridpur", harvestInDays: 21, totalKg: 1800, soldKg: 0, pricePerKg: 42, minOrderKg: 10, deliveryCharge: 70, status: "open", operatorEmail: "operator1@gmail.com" },
  { key: "seed-hilsa", crop: "Padma River Hilsa", title: "Padma Hilsa, boat-to-buyer", district: "Rajbari", harvestInDays: 8, totalKg: 400, soldKg: 0, pricePerKg: 850, minOrderKg: 2, deliveryCharge: 120, status: "open", operatorEmail: "operator1@gmail.com" },
  { key: "seed-cardamom", crop: "Green Cardamom", title: "Sylhet Green Cardamom, hand-picked", district: "Sylhet", harvestInDays: 16, totalKg: 150, soldKg: 0, pricePerKg: 1200, minOrderKg: 1, deliveryCharge: 80, status: "open", operatorEmail: "operator2@gmail.com" },
  { key: "seed-sold-out", crop: "Himsagar Mango", title: "Rajshahi Himsagar, early reserve (Sold Out)", district: "Rajshahi", harvestInDays: 10, totalKg: 500, soldKg: 500, pricePerKg: 130, minOrderKg: 5, deliveryCharge: 60, status: "open", operatorEmail: "operator1@gmail.com" },
  { key: "seed-dispatched-1", crop: "Himsagar Mango", title: "Himsagar Mango, dispatched batch", district: "Rajshahi", harvestInDays: -4, totalKg: 700, soldKg: 200, pricePerKg: 125, minOrderKg: 5, deliveryCharge: 60, status: "dispatched", operatorEmail: "operator1@gmail.com" },
  { key: "seed-dispatched-2", crop: "Boro Rice", title: "Boro Rice, dispatched harvest", district: "Naogaon", harvestInDays: -3, totalKg: 1500, soldKg: 300, pricePerKg: 68, minOrderKg: 20, deliveryCharge: 80, status: "dispatched", operatorEmail: "operator1@gmail.com" },
  { key: "seed-delivered-1", crop: "Himsagar Mango", title: "Himsagar Mango, delivered earlier", district: "Cumilla", harvestInDays: -25, totalKg: 900, soldKg: 250, pricePerKg: 120, minOrderKg: 5, deliveryCharge: 60, status: "delivered", operatorEmail: "operator2@gmail.com" },
  { key: "seed-delivered-2", crop: "Sundarbans Honey", title: "Sundarbans Honey, delivered batch", district: "Khulna", harvestInDays: -20, totalKg: 250, soldKg: 50, pricePerKg: 620, minOrderKg: 2, deliveryCharge: 70, status: "delivered", operatorEmail: "operator2@gmail.com" },
];

async function main() {
  await connectToMongoDB();
  const users = db.collection("user");
  const accounts = db.collection("account");
  const crops = db.collection("crops");
  const batches = db.collection("batches");
  const orders = db.collection("orders");
  const payments = db.collection("payments");

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const userByEmail = new Map<
    string,
    { _id: ObjectId; name: string; email: string; farmName: string; phone?: string; address?: string }
  >();

  for (const spec of USERS) {
    let user = await users.findOne({ email: spec.email });
    if (!user) {
      const _id = new ObjectId();
      await users.insertOne({
        _id,
        name: spec.name,
        email: spec.email,
        emailVerified: true,
        role: spec.role,
        phone: spec.phone,
        district: spec.district,
        address: spec.address,
        farmName: spec.farmName,
        isVerified: spec.isVerified,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await accounts.insertOne({
        _id: new ObjectId(),
        accountId: _id.toString(),
        providerId: "credential",
        userId: _id,
        password: passwordHash,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      user = await users.findOne({ _id });
      console.log(`Created user ${spec.email}`);
    }
    if (!user) throw new Error(`Failed to ensure user ${spec.email}`);
    userByEmail.set(spec.email, {
      _id: user._id as ObjectId,
      name: user.name as string,
      email: user.email as string,
      farmName: (user.farmName as string) || "",
      phone: user.phone as string | undefined,
      address: user.address as string | undefined,
    });
  }

  const cropByName = new Map<string, { _id: ObjectId; name: string; category: string; image: string }>();
  for (const crop of CROPS) {
    await crops.updateOne(
      { name: crop.name },
      { $set: { ...crop, isActive: true, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
    const doc = await crops.findOne({ name: crop.name });
    if (!doc) throw new Error(`Failed to ensure crop ${crop.name}`);
    cropByName.set(crop.name, {
      _id: doc._id as ObjectId,
      name: doc.name,
      category: doc.category,
      image: doc.image,
    });
  }
  console.log(`Ensured ${cropByName.size} active crops`);

  const buyer = userByEmail.get("buyer1@gmail.com")!;
  const methods = ["bKash", "VISA-Dutch Bangla", "NAGAD", "Mastercard"];

  for (let i = 0; i < BATCHES.length; i++) {
    const spec = BATCHES[i];
    const existing = await batches.findOne({ seedKey: spec.key });
    if (existing) continue;

    const crop = cropByName.get(spec.crop)!;
    const operator = userByEmail.get(spec.operatorEmail)!;
    const now = new Date();
    const batchId = new ObjectId();
    const availableKg = spec.totalKg - spec.soldKg;

    await batches.insertOne({
      _id: batchId,
      seedKey: spec.key,
      cropId: crop._id,
      cropName: crop.name,
      category: crop.category,
      title: spec.title,
      description: `Fresh ${crop.name.toLowerCase()} from ${spec.district}, hand-picked and packed by ${operator.farmName} for pre-order buyers.`,
      image: crop.image,
      district: spec.district,
      harvestDate: daysFromNow(spec.harvestInDays),
      totalKg: spec.totalKg,
      availableKg,
      pricePerKg: spec.pricePerKg,
      minOrderKg: spec.minOrderKg,
      deliveryCharge: spec.deliveryCharge,
      status: spec.status,
      operatorId: operator._id,
      operatorName: operator.name,
      operatorEmail: operator.email,
      farmName: operator.farmName,
      createdAt: now,
      updatedAt: now,
    });

    if (spec.soldKg <= 0) continue;

    const tranId = `SEED-${spec.key.toUpperCase()}-${randomUUID().slice(0, 8)}`;
    const orderId = new ObjectId();
    const orderStatus =
      spec.status === "delivered" ? "delivered" : spec.status === "dispatched" ? "dispatched" : "confirmed";
    const totalAmount = spec.soldKg * spec.pricePerKg + spec.deliveryCharge;
    const valId = `SEEDVAL-${randomUUID().slice(0, 12)}`;
    const cardType = methods[i % methods.length];

    await orders.insertOne({
      _id: orderId,
      batchId,
      batchTitle: spec.title,
      cropName: crop.name,
      image: crop.image,
      harvestDate: daysFromNow(spec.harvestInDays),
      operatorEmail: operator.email,
      farmName: operator.farmName,
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerPhone: buyer.phone ?? "01700000004",
      deliveryAddress: buyer.address ?? "Gulshan 2, Dhaka",
      deliveryDistrict: "Dhaka",
      quantityKg: spec.soldKg,
      pricePerKg: spec.pricePerKg,
      deliveryCharge: spec.deliveryCharge,
      totalAmount,
      status: orderStatus,
      paymentStatus: "paid",
      tranId,
      valId,
      createdAt: now,
      updatedAt: now,
    });

    await payments.insertOne({
      orderId,
      batchId,
      tranId,
      valId,
      bankTranId: `SEEDBANK-${randomUUID().slice(0, 10)}`,
      amount: totalAmount,
      storeAmount: totalAmount,
      currency: "BDT",
      status: "VALID",
      cardType,
      buyerEmail: buyer.email,
      operatorEmail: operator.email,
      cropName: crop.name,
      createdAt: now,
      validatedAt: now,
    });

    console.log(`Created batch "${spec.title}" (${spec.status}) + VALID order/payment`);
  }

  await disconnectFromMongoDB();
  console.log("Seed complete.");
}

main().catch(async (error) => {
  console.error("Seed failed:", error);
  await disconnectFromMongoDB();
  process.exit(1);
});
