import { ObjectId } from "mongodb";
import { AppError } from "../../middlewares/errorHandler.ts";
import { buildPagination, parsePagination } from "../../utils/pagination.ts";
import { userCollection, type UserRole } from "./user.model.ts";

function toObjectId(id: string) {
  if (!ObjectId.isValid(id)) throw new AppError(400, "Invalid user id.");
  return new ObjectId(id);
}

const sanitize = (user: Record<string, unknown>) => {
  const { ...safe } = user;
  return safe;
};

const listUsers = async (query: {
  role?: string;
  search?: string;
  page?: unknown;
  limit?: unknown;
}) => {
  const filter: Record<string, unknown> = {};

  if (query.role && ["user", "operator", "admin"].includes(query.role)) {
    filter.role = query.role as UserRole;
  }

  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { farmName: { $regex: search, $options: "i" } },
      { district: { $regex: search, $options: "i" } },
    ];
  }

  const { page, limit, skip } = parsePagination(query);
  const [users, total] = await Promise.all([
    userCollection
      .find(filter, {
        projection: {
          name: 1,
          email: 1,
          image: 1,
          role: 1,
          phone: 1,
          district: 1,
          address: 1,
          farmName: 1,
          isVerified: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    userCollection.countDocuments(filter),
  ]);

  return {
    items: users.map((u) => sanitize(u as unknown as Record<string, unknown>)),
    pagination: buildPagination(page, limit, total),
  };
};

const getUserById = async (id: string) => {
  const user = await userCollection.findOne(
    { _id: toObjectId(id) },
    { projection: { name: 1, email: 1, image: 1, role: 1, phone: 1, district: 1, address: 1, farmName: 1, isVerified: 1, createdAt: 1, updatedAt: 1 } },
  );
  if (!user) throw new AppError(404, "User not found.");
  return user;
};

const verifyOperator = async (id: string, isVerified: boolean) => {
  const _id = toObjectId(id);
  const user = await userCollection.findOne({ _id });
  if (!user) throw new AppError(404, "User not found.");
  if (user.role !== "operator") {
    throw new AppError(400, "Only operator accounts can be verified.");
  }

  await userCollection.updateOne({ _id }, { $set: { isVerified, updatedAt: new Date() } });
  return userCollection.findOne({ _id }, { projection: { name: 1, email: 1, role: 1, phone: 1, district: 1, farmName: 1, isVerified: 1, createdAt: 1 } });
};

const updateProfile = async (id: string, payload: Record<string, unknown>) => {
  const _id = toObjectId(id);
  const allowed: Record<string, unknown> = {};

  if (typeof payload.name === "string" && payload.name.trim()) allowed.name = payload.name.trim();
  if (typeof payload.phone === "string") allowed.phone = payload.phone.trim();
  if (typeof payload.district === "string") allowed.district = payload.district.trim();
  if (typeof payload.address === "string") allowed.address = payload.address.trim();
  if (typeof payload.image === "string") allowed.image = payload.image.trim();

  // farmName only meaningful for operators but safe to store if provided
  if (typeof payload.farmName === "string") allowed.farmName = payload.farmName.trim();

  if (Object.keys(allowed).length === 0) {
    throw new AppError(400, "No valid fields to update.");
  }

  allowed.updatedAt = new Date();
  const result = await userCollection.updateOne({ _id }, { $set: allowed });
  if (result.matchedCount === 0) throw new AppError(404, "User not found.");

  return userCollection.findOne(
    { _id },
    { projection: { name: 1, email: 1, image: 1, role: 1, phone: 1, district: 1, address: 1, farmName: 1, isVerified: 1, createdAt: 1, updatedAt: 1 } },
  );
};

export default {
  listUsers,
  getUserById,
  verifyOperator,
  updateProfile,
};
