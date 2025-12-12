export interface Product {
  imei: string; // Used as ID/Barcode
  name: string;
  priceUSD: number;
  stock: number;
  category: string;
}

export interface CartItem extends Product {
  quantity: number;
}

export interface Client {
  name: string;
  cedula: string;
  phone: string;
  address: string; // Added field
}

export interface Installment {
  number: number;
  date: string;
  amountUSD: number;
  amountBs: number;
}

export type PaymentType = 'CONTADO' | 'CREDITO';
export type CreditProvider = 'CASHEA' | 'ZONA_NARANJA' | 'WEPA' | 'CHOLLO';

export interface SaleData {
  id: string;
  date: string;
  client: Client;
  items: CartItem[];
  totalUSD: number;
  exchangeRate: number;
  paymentType: PaymentType;
  creditDetails?: {
    provider: CreditProvider;
    initialPaymentUSD: number;
    installments: Installment[];
  };
  observations: string;
}

export interface ReturnData {
  saleId: string;
  date: string;
  items: { imei: string; name: string; quantity: number }[];
  reason: string;
}