import { Installment } from '../types';

export const formatCurrency = (amount: number, currency: 'USD' | 'Bs') => {
  return new Intl.NumberFormat('es-VE', {
    style: 'currency',
    currency: currency === 'Bs' ? 'VES' : 'USD',
    minimumFractionDigits: 2
  }).format(amount);
};

export const calculateInstallments = (
  remainingAmountUSD: number,
  exchangeRate: number
): Installment[] => {
  const installments: Installment[] = [];
  const amountPerInstallment = remainingAmountUSD / 6;
  const today = new Date();
  
  // Logic: 15th and 30th.
  // Find next payment date
  let nextDate = new Date(today);
  if (today.getDate() < 15) {
    nextDate.setDate(15);
  } else {
    // Move to end of month (approx 30)
    nextDate = new Date(today.getFullYear(), today.getMonth() + 1, 0); 
  }

  for (let i = 0; i < 6; i++) {
    installments.push({
      number: i + 1,
      date: nextDate.toLocaleDateString('es-VE'),
      amountUSD: amountPerInstallment,
      amountBs: amountPerInstallment * exchangeRate
    });

    // Advance to next period
    if (nextDate.getDate() === 15) {
      // Move to end of current month
      nextDate = new Date(nextDate.getFullYear(), nextDate.getMonth() + 1, 0);
    } else {
      // Move to 15th of next month
      nextDate = new Date(nextDate.getFullYear(), nextDate.getMonth() + 1, 15);
    }
  }

  return installments;
};