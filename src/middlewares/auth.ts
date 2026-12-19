import type { NextFunction, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { ObjectId } from "mongodb";
import { auth } from "../modules/auth/auth.ts";
import { db } from "../config/db.ts";
import { AppError } from "./errorHandler.ts";

export type AppRole = "user" | "operator" | "admin";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  phone?: string;
  district?: string;
  address?: string;
  farmName?: string;
  isVerified: boolean;
  image?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

const usersCollection = db.collection("user"); // Better Auth default collection name

function normalizeRole(role: unknown): AppRole {
  return role === "admin" || role === "operator" || role === "user" ? role : "user";
}

function toObjectId(id: string) {
  try {
    return new ObjectId(id);
  } catch {
    return null;
  }
}

export async function getSessionUser(req: Request): Promise<AuthUser | null> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  const sessionUser = session?.user as Record<string, unknown> | undefined;
  if (!sessionUser?.id || !sessionUser?.email) return null;

  const id = String(sessionUser.id);
  const objectId = toObjectId(id);
  const dbUser = await usersCollection.findOne(
    objectId ? { _id: objectId } : ({ id } as never),
    {
      projection: {
        name: 1,
        email: 1,
        role: 1,
        phone: 1,
        district: 1,
        address: 1,
        farmName: 1,
        isVerified: 1,
        image: 1,
      },
    },
  );

  const source = (dbUser ?? sessionUser) as Record<string, unknown>;
  return {
    id,
    name: String(source.name ?? sessionUser.name ?? ""),
    email: String(source.email ?? sessionUser.email ?? ""),
    role: normalizeRole(source.role ?? sessionUser.role),
    phone: typeof source.phone === "string" ? source.phone : undefined,
    district: typeof source.district === "string" ? source.district : undefined,
    address: typeof source.address === "string" ? source.address : undefined,
    farmName: typeof source.farmName === "string" ? source.farmName : undefined,
    isVerified: source.isVerified === true,
    image: typeof source.image === "string" ? source.image : null,
  };
}

export async function attachAuthUser(req: Request, _res: Response, next: NextFunction) {
  try {
    req.authUser = (await getSessionUser(req)) ?? undefined;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.authUser) {
    next(new AppError(401, "You must be logged in to access this resource."));
    return;
  }
  next();
}

export function requireRole(...roles: AppRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.authUser) {
      next(new AppError(401, "You must be logged in to access this resource."));
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      next(new AppError(403, "You do not have permission to perform this action."));
      return;
    }
    next();
  };
}

export function requireVerifiedOperator(req: Request, _res: Response, next: NextFunction) {
  if (!req.authUser) {
    next(new AppError(401, "You must be logged in to access this resource."));
    return;
  }
  if (req.authUser.role !== "operator") {
    next(new AppError(403, "Only operators can perform this action."));
    return;
  }
  if (!req.authUser.isVerified) {
    next(new AppError(403, "Your operator account is waiting for admin verification."));
    return;
  }
  next();
}
