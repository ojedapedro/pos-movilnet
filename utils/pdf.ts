import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { SaleData } from '../types';
import { APP_CONFIG } from '../constants';
import { formatCurrency } from './calculations';

export const generatePDF = (sale: SaleData) => {
  const doc = new jsPDF();

  // --- Header ---
  // Logo placeholder text if image fails to load due to CORS in this environment
  doc.setFontSize(22);
  doc.setTextColor(255, 102, 0); // Movilnet Orange
  doc.text(APP_CONFIG.companyName, 14, 20);
  
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text(APP_CONFIG.address, 14, 28);
  doc.text(`Tel: ${APP_CONFIG.phone}`, 14, 33);
  
  // Date and ID
  doc.setFontSize(12);
  doc.text(`Nota de Entrega #${sale.id.slice(0, 8)}`, 140, 20);
  doc.text(`Fecha: ${new Date(sale.date).toLocaleString('es-VE')}`, 140, 28);

  // --- Client Info ---
  doc.setDrawColor(200, 200, 200);
  doc.line(14, 40, 196, 40);
  
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Datos del Cliente:', 14, 48);
  
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Nombre: ${sale.client.name}`, 14, 55);
  doc.text(`Cédula: ${sale.client.cedula}`, 14, 60);
  doc.text(`Teléfono: ${sale.client.phone}`, 100, 55);

  // --- Products Table ---
  const tableBody = sale.items.map(item => [
    item.imei,
    item.name,
    item.quantity,
    formatCurrency(item.priceUSD, 'USD'),
    formatCurrency(item.priceUSD * item.quantity, 'USD')
  ]);

  autoTable(doc, {
    startY: 70,
    head: [['IMEI/Código', 'Producto', 'Cant', 'Precio Unit ($)', 'Total ($)']],
    body: tableBody,
    theme: 'striped',
    headStyles: { fillColor: [255, 102, 0] }, // Orange Header
  });

  // --- Totals & Payment ---
  const finalY = (doc as any).lastAutoTable.finalY + 10;
  
  doc.setFontSize(11);
  doc.text('Resumen de Pago', 14, finalY);
  
  doc.setFontSize(10);
  doc.text(`Total a Pagar: ${formatCurrency(sale.totalUSD, 'USD')}`, 14, finalY + 8);
  doc.text(`Tasa de Cambio: ${sale.exchangeRate} Bs/$`, 14, finalY + 14);
  doc.text(`Total en Bolívares: ${formatCurrency(sale.totalUSD * sale.exchangeRate, 'Bs')}`, 14, finalY + 20);

  doc.text(`Método: ${sale.paymentType}`, 120, finalY + 8);

  if (sale.paymentType === 'CREDITO' && sale.creditDetails) {
    const cred = sale.creditDetails;
    const creditY = finalY + 30;
    
    doc.setFont('helvetica', 'bold');
    doc.text(`Financiamiento: ${cred.provider}`, 14, creditY);
    doc.setFont('helvetica', 'normal');
    
    doc.text(`Inicial: ${formatCurrency(cred.initialPaymentUSD, 'USD')}`, 14, creditY + 6);
    doc.text(`Cuotas Restantes (6):`, 14, creditY + 12);
    
    const installmentData = cred.installments.map(ins => [
      `Cuota ${ins.number}`,
      ins.date,
      formatCurrency(ins.amountUSD, 'USD'),
      formatCurrency(ins.amountBs, 'Bs')
    ]);

    autoTable(doc, {
      startY: creditY + 15,
      head: [['#', 'Fecha', 'Monto ($)', 'Monto (Bs)']],
      body: installmentData,
      theme: 'grid',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [0, 84, 166] } // Blue Header for Credit
    });
  }

  // --- Footer ---
  const pageHeight = doc.internal.pageSize.height;
  doc.setFontSize(8);
  doc.setTextColor(100);
  doc.text('Gracias por su compra en ACI Movilnet. Conserve este documento.', 14, pageHeight - 10);
  if(sale.observations) {
      doc.text(`Obs: ${sale.observations}`, 14, pageHeight - 15);
  }

  return doc;
};