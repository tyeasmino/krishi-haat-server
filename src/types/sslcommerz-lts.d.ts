declare module "sslcommerz-lts" {
  interface SslCommerzPaymentData {
    [key: string]: string | number | boolean | undefined;
  }

  interface SslCommerzInitResponse {
    [key: string]: unknown;
  }

  class SSLCommerzPayment {
    constructor(storeId: string, storePassword: string, isLive?: boolean);
    init(data: SslCommerzPaymentData): Promise<SslCommerzInitResponse>;
    validate(data: { val_id: string }): Promise<SslCommerzInitResponse>;
  }

  export default SSLCommerzPayment;
}
