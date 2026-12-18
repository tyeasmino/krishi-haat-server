import paymentController from "./payment.controller.ts";

const loadAllPayments = async () => {
  const cursor = paymentController.find();
  const result = await cursor.toArray();
  return result;
};

export default {
  loadAllPayments,
};
