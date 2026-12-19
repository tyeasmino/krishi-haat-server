import { db } from "../../config/db.ts";

const loadAllPayments = async () => {
  return db.collection("payments").find().toArray();
};

export default {
  loadAllPayments,
};
