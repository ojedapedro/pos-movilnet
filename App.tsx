import React, { useState, useEffect, useRef } from 'react';
import { ShoppingCart, Smartphone, CreditCard, FileText, Printer, Save, Trash2, Search, SmartphoneCharging, RefreshCw, Send, DollarSign, X, ArrowLeftRight, UserPlus, MapPin } from 'lucide-react';
import { Product, CartItem, Client, SaleData, PaymentType, CreditProvider, Installment } from './types';
import { INITIAL_PRODUCTS, CREDIT_PROVIDERS, APP_CONFIG } from './constants';
import { calculateInstallments, formatCurrency } from './utils/calculations';
import { generatePDF } from './utils/pdf';

type ViewMode = 'POS' | 'INVENTORY' | 'RETURNS';

// Helper to wrap google.script.run in a Promise
const runGoogleScript = (funcName: string, ...args: any[]) => {
  return new Promise<any>((resolve, reject) => {
    if (!(window as any).google) {
      console.warn(`[DEV MODE] Calling ${funcName} with args:`, args);
      // Mock responses for development without GAS environment
      if (funcName === 'findSale') {
         if(args[0] === 'error') resolve(null);
         resolve({
            id: args[0],
            date: new Date().toISOString(),
            client: { name: 'Cliente Mock', cedula: '123', phone: '555', address: 'Mock Addr' },
            items: [{ imei: '123', name: 'Mock Product', quantity: 1, priceUSD: 100, stock: 10, category: 'Celular' }],
            totalUSD: 100,
            exchangeRate: 36.5,
            paymentType: 'CONTADO',
            observations: 'Mock data'
         });
      }
      resolve({ success: true, message: 'Simulated Success' }); 
      return;
    }
    
    (window as any).google.script.run
      .withSuccessHandler(resolve)
      .withFailureHandler((err: any) => {
        alert("Error de Servidor: " + err.message);
        reject(err);
      })
      [funcName](...args);
  });
};

const App: React.FC = () => {
  // View State
  const [viewMode, setViewMode] = useState<ViewMode>('POS');

  // State
  const [exchangeRate, setExchangeRate] = useState<number>(36.5);
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [client, setClient] = useState<Client>({ name: '', cedula: '', phone: '', address: '' });
  const [saveClientInfo, setSaveClientInfo] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Payment State
  const [paymentType, setPaymentType] = useState<PaymentType>('CONTADO');
  const [selectedProvider, setSelectedProvider] = useState<CreditProvider>('CASHEA');
  const [initialPaymentUSD, setInitialPaymentUSD] = useState<number>(0);
  const [observations, setObservations] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastSale, setLastSale] = useState<SaleData | null>(null);

  // Returns State
  const [returnSearch, setReturnSearch] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [foundSaleForReturn, setFoundSaleForReturn] = useState<SaleData | null>(null);

  // Refs
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  // Load Products from Backend on Mount
  useEffect(() => {
    const loadProducts = async () => {
       try {
         const serverProducts = await runGoogleScript('getProducts');
         if(Array.isArray(serverProducts) && serverProducts.length > 0) {
             setProducts(serverProducts);
         }
       } catch (e) {
         console.error("Could not load products", e);
       }
    };
    loadProducts();
  }, []);

  // Derived State
  const subtotalUSD = cart.reduce((acc, item) => acc + (item.priceUSD * item.quantity), 0);
  const totalBs = subtotalUSD * exchangeRate;
  
  const remainingUSD = Math.max(0, subtotalUSD - initialPaymentUSD);
  const installments = paymentType === 'CREDITO' 
    ? calculateInstallments(remainingUSD, exchangeRate) 
    : [];

  // Handlers
  const handleAddToCart = (product: Product) => {
    const existing = cart.find(item => item.imei === product.imei);
    if (existing) {
      if (existing.quantity < product.stock) {
        setCart(cart.map(item => item.imei === product.imei ? { ...item, quantity: item.quantity + 1 } : item));
      } else {
        alert("Stock insuficiente");
      }
    } else {
      setCart([...cart, { ...product, quantity: 1 }]);
    }
  };

  const removeFromCart = (imei: string) => {
    setCart(cart.filter(item => item.imei !== imei));
  };

  const handleBarcodeScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const imei = barcodeInputRef.current?.value;
      if (imei) {
        const product = products.find(p => p.imei === imei);
        if (product) {
          handleAddToCart(product);
          if(barcodeInputRef.current) barcodeInputRef.current.value = '';
        } else {
          alert('Producto no encontrado');
        }
      }
    }
  };

  const processSale = async () => {
    if (cart.length === 0 || !client.name || !client.cedula) {
      alert('Por favor complete el carrito y los datos del cliente.');
      return;
    }
    if (paymentType === 'CREDITO' && initialPaymentUSD >= subtotalUSD) {
       alert('La inicial no puede ser mayor o igual al total en crédito.');
       return;
    }

    setIsProcessing(true);

    const saleId = `ACI-${Date.now().toString().slice(-6)}`;
    const newSale: SaleData = {
      id: saleId,
      date: new Date().toISOString(),
      client,
      items: [...cart],
      totalUSD: subtotalUSD,
      exchangeRate,
      paymentType,
      creditDetails: paymentType === 'CREDITO' ? {
        provider: selectedProvider,
        initialPaymentUSD,
        installments
      } : undefined,
      observations
    };

    try {
      // Call Backend
      const response = await runGoogleScript('registerSale', newSale, saveClientInfo);
      
      if (response && response.success) {
        setLastSale(newSale);
        setCart([]);
        setClient({ name: '', cedula: '', phone: '', address: '' });
        setObservations('');
        setInitialPaymentUSD(0);
        setSaveClientInfo(false);
      } else {
        alert("Error al guardar venta: " + (response?.message || "Desconocido"));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSearchForReturn = async () => {
    if (returnSearch.length < 3) return;
    setIsProcessing(true);
    try {
        const sale = await runGoogleScript('findSale', returnSearch);
        if (sale) {
            setFoundSaleForReturn(sale);
        } else {
            alert("Venta no encontrada en el sistema.");
            setFoundSaleForReturn(null);
        }
    } catch(e) { console.error(e); }
    setIsProcessing(false);
  };

  const processReturn = async () => {
      if(!foundSaleForReturn) return;
      if(!returnReason) {
          alert("Debe indicar el motivo de la devolución");
          return;
      }
      setIsProcessing(true);
      
      const returnData = {
          saleId: foundSaleForReturn.id,
          items: foundSaleForReturn.items, // Devolviendo todos por simplicidad, se podría refinar
          reason: returnReason
      };

      try {
          const res = await runGoogleScript('processReturnBackend', returnData);
          if(res && res.success) {
              alert(`Devolución procesada. Inventario restaurado.`);
              setFoundSaleForReturn(null);
              setReturnReason('');
              setReturnSearch('');
          } else {
              alert("Error procesando devolución");
          }
      } catch (e) { console.error(e); }
      
      setIsProcessing(false);
  };

  const handleDownloadPDF = () => {
    if (lastSale) {
      const doc = generatePDF(lastSale);
      doc.save(`Nota_${lastSale.id}.pdf`);
    }
  };

  const handleWhatsApp = () => {
    if (lastSale) {
      const message = `Hola ${lastSale.client.name}, gracias por su compra en ACI Movilnet. Adjunto encontrará el resumen de su compra #${lastSale.id}. Total: $${lastSale.totalUSD}`;
      const url = `https://wa.me/58${lastSale.client.phone.replace(/^0/, '')}?text=${encodeURIComponent(message)}`;
      window.open(url, '_blank');
      alert('Se abrirá WhatsApp. Por favor descargue el PDF y adjúntelo manualmente al chat.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      
      {/* Sidebar / Left Panel */}
      <aside className="w-full md:w-64 bg-slate-900 text-white flex-shrink-0">
        <div className="p-6 bg-movilnet-orange flex items-center justify-center">
             <div className="text-center">
                 <h1 className="text-2xl font-bold tracking-tighter">ACI MOVILNET</h1>
                 <p className="text-xs opacity-90">Punto de Venta</p>
             </div>
        </div>

        <div className="p-4 space-y-6">
          <div className="bg-slate-800 p-4 rounded-lg border border-slate-700">
            <label className="text-xs text-slate-400 block mb-1">Tasa de Cambio (Bs/$)</label>
            <div className="flex items-center gap-2">
               <RefreshCw size={16} className="text-movilnet-orange" />
               <input 
                 type="number" 
                 value={exchangeRate} 
                 onChange={(e) => setExchangeRate(parseFloat(e.target.value))}
                 className="bg-transparent border-b border-slate-600 w-full text-lg font-mono focus:outline-none focus:border-movilnet-orange text-right"
               />
            </div>
          </div>

          <nav className="space-y-2">
            <button 
                onClick={() => setViewMode('POS')}
                className={`w-full flex items-center gap-3 p-3 rounded transition ${viewMode === 'POS' ? 'bg-movilnet-blue text-white' : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'}`}>
              <ShoppingCart size={18} /> Nueva Venta
            </button>
            <button 
                onClick={() => setViewMode('RETURNS')}
                className={`w-full flex items-center gap-3 p-3 rounded transition ${viewMode === 'RETURNS' ? 'bg-movilnet-blue text-white' : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'}`}>
              <ArrowLeftRight size={18} /> Devoluciones
            </button>
            <button className="w-full flex items-center gap-3 p-3 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition">
              <SmartphoneCharging size={18} /> Inventario
            </button>
          </nav>
        </div>
      </aside>

      {/* Main Content Area - Switched by State */}
      <main className="flex-1 flex flex-col md:flex-row overflow-hidden bg-gray-50 h-screen">
        
        {viewMode === 'POS' && (
          <>
            {/* Center: Product Selection */}
            <div className="flex-1 flex flex-col h-full border-r border-gray-200">
              <header className="bg-white p-4 border-b border-gray-200 flex items-center justify-between shadow-sm z-10">
                 <div className="flex items-center gap-2 w-full max-w-lg">
                    <Search className="text-gray-400" />
                    <input 
                      type="text" 
                      placeholder="Buscar producto por nombre o escanear código..." 
                      className="w-full outline-none text-gray-700"
                      ref={barcodeInputRef}
                      onKeyDown={handleBarcodeScan}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                 </div>
              </header>

              <div className="flex-1 overflow-y-auto p-4">
                 <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                   {products.filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.imei.includes(searchQuery)).map(product => (
                     <div key={product.imei} 
                          onClick={() => handleAddToCart(product)}
                          className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 hover:shadow-md hover:border-movilnet-orange cursor-pointer transition flex flex-col justify-between group">
                        <div className="mb-2">
                           <span className="text-xs font-bold text-movilnet-blue bg-blue-50 px-2 py-0.5 rounded-full">{product.category}</span>
                           <h3 className="font-semibold text-gray-800 mt-2 leading-tight group-hover:text-movilnet-orange">{product.name}</h3>
                           <p className="text-xs text-gray-500 font-mono mt-1">{product.imei}</p>
                        </div>
                        <div className="flex justify-between items-end mt-2">
                           <div>
                             <p className="text-lg font-bold text-gray-900">${product.priceUSD}</p>
                             <p className="text-xs text-gray-400">Stock: {product.stock}</p>
                           </div>
                           <button className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-movilnet-orange group-hover:bg-movilnet-orange group-hover:text-white transition">
                             +
                           </button>
                        </div>
                     </div>
                   ))}
                 </div>
              </div>
            </div>

            {/* Right: Cart & Checkout */}
            <div className="w-full md:w-96 bg-white shadow-xl flex flex-col h-full z-20">
              <div className="p-5 border-b border-gray-100 bg-gray-50">
                 <h2 className="font-bold text-lg text-gray-800 flex items-center gap-2">
                   <Smartphone className="text-movilnet-orange" />
                   Detalles de Compra
                 </h2>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {/* Client Form */}
                <div className="space-y-3 bg-blue-50 p-3 rounded-lg border border-blue-100">
                   <div className="flex justify-between items-center">
                       <h3 className="text-xs font-bold text-movilnet-blue uppercase tracking-wider">Datos del Cliente</h3>
                       <label className="flex items-center gap-1 cursor-pointer text-xs text-blue-600">
                           <input 
                             type="checkbox" 
                             checked={saveClientInfo} 
                             onChange={e => setSaveClientInfo(e.target.checked)}
                             className="rounded text-movilnet-orange focus:ring-movilnet-orange"
                           />
                           Guardar
                       </label>
                   </div>
                   <input 
                      type="text" placeholder="Nombre y Apellido" 
                      className="w-full p-2 border border-gray-300 rounded text-sm focus:border-movilnet-blue outline-none"
                      value={client.name} onChange={e => setClient({...client, name: e.target.value})}
                   />
                   <div className="flex gap-2">
                     <input 
                        type="text" placeholder="C.I. / RIF" 
                        className="w-1/2 p-2 border border-gray-300 rounded text-sm focus:border-movilnet-blue outline-none"
                        value={client.cedula} onChange={e => setClient({...client, cedula: e.target.value})}
                     />
                     <input 
                        type="tel" placeholder="Teléfono" 
                        className="w-1/2 p-2 border border-gray-300 rounded text-sm focus:border-movilnet-blue outline-none"
                        value={client.phone} onChange={e => setClient({...client, phone: e.target.value})}
                     />
                   </div>
                   <div className="flex items-center gap-2 border border-gray-300 rounded bg-white px-2">
                     <MapPin size={14} className="text-gray-400" />
                     <input 
                        type="text" placeholder="Dirección" 
                        className="w-full p-2 text-sm focus:outline-none"
                        value={client.address} onChange={e => setClient({...client, address: e.target.value})}
                     />
                   </div>
                </div>

                {/* Cart Items */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-gray-400 uppercase">Productos ({cart.length})</h3>
                  {cart.length === 0 ? (
                    <div className="text-center py-8 text-gray-400 text-sm italic">
                       Carrito vacío. Escanee un producto.
                    </div>
                  ) : (
                    cart.map(item => (
                      <div key={item.imei} className="flex justify-between items-center bg-gray-50 p-2 rounded">
                        <div>
                          <p className="text-sm font-medium text-gray-800">{item.name}</p>
                          <p className="text-xs text-gray-500">{item.quantity} x ${item.priceUSD}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-sm">${item.priceUSD * item.quantity}</span>
                          <button onClick={() => removeFromCart(item.imei)} className="text-red-400 hover:text-red-600">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                
                {/* Payment Method */}
                 <div className="space-y-3 pt-2 border-t border-gray-100">
                   <h3 className="text-xs font-bold text-gray-400 uppercase">Forma de Pago</h3>
                   <div className="flex gap-2">
                     <button 
                        onClick={() => setPaymentType('CONTADO')}
                        className={`flex-1 py-2 text-sm rounded font-medium border ${paymentType === 'CONTADO' ? 'bg-movilnet-blue text-white border-movilnet-blue' : 'bg-white text-gray-600 border-gray-300'}`}>
                        Contado
                     </button>
                     <button 
                        onClick={() => setPaymentType('CREDITO')}
                        className={`flex-1 py-2 text-sm rounded font-medium border ${paymentType === 'CREDITO' ? 'bg-movilnet-orange text-white border-movilnet-orange' : 'bg-white text-gray-600 border-gray-300'}`}>
                        Crédito
                     </button>
                   </div>

                   {paymentType === 'CREDITO' && (
                     <div className="bg-orange-50 p-3 rounded border border-orange-200 space-y-3 animate-fade-in">
                        <label className="block text-xs font-bold text-orange-800">Proveedor</label>
                        <select 
                          className="w-full p-2 text-sm border border-orange-200 rounded"
                          value={selectedProvider}
                          onChange={(e) => setSelectedProvider(e.target.value as CreditProvider)}
                        >
                          {CREDIT_PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                        </select>

                        <label className="block text-xs font-bold text-orange-800">Monto Inicial ($)</label>
                        <div className="relative">
                           <span className="absolute left-3 top-2 text-gray-400 text-sm">$</span>
                           <input 
                             type="number" 
                             className="w-full pl-8 p-2 text-sm border border-orange-200 rounded"
                             value={initialPaymentUSD}
                             onChange={(e) => setInitialPaymentUSD(parseFloat(e.target.value) || 0)}
                           />
                        </div>
                        
                        <div className="mt-2 text-xs text-orange-800">
                           <p>Restante a financiar: <strong>${formatCurrency(remainingUSD, 'USD').replace('US$', '')}</strong></p>
                           <p className="mt-1">6 Cuotas quincenales de: <strong>${formatCurrency(remainingUSD / 6, 'USD').replace('US$', '')}</strong></p>
                        </div>
                     </div>
                   )}
                   
                   <textarea 
                     placeholder="Observaciones..."
                     className="w-full p-2 text-sm border border-gray-300 rounded h-16 resize-none"
                     value={observations}
                     onChange={e => setObservations(e.target.value)}
                   ></textarea>
                 </div>

              </div>

              {/* Footer Totals */}
              <div className="bg-slate-900 text-white p-5 space-y-2">
                <div className="flex justify-between items-center text-sm text-slate-400">
                   <span>Subtotal USD</span>
                   <span>{formatCurrency(subtotalUSD, 'USD')}</span>
                </div>
                <div className="flex justify-between items-center text-xl font-bold">
                   <span>Total USD</span>
                   <span className="text-movilnet-orange">{formatCurrency(subtotalUSD, 'USD')}</span>
                </div>
                <div className="flex justify-between items-center text-sm border-t border-slate-700 pt-2 text-emerald-400">
                   <span>Total Bs (Tasa {exchangeRate})</span>
                   <span>{formatCurrency(totalBs, 'Bs')}</span>
                </div>

                <button 
                  onClick={processSale}
                  disabled={isProcessing || cart.length === 0}
                  className={`w-full mt-4 py-3 rounded-lg font-bold text-lg flex justify-center items-center gap-2 transition ${isProcessing ? 'bg-gray-600 cursor-not-allowed' : 'bg-movilnet-orange hover:bg-orange-600 shadow-lg shadow-orange-900/20'}`}
                >
                  {isProcessing ? <RefreshCw className="animate-spin" /> : <Save size={20} />}
                  {isProcessing ? 'Procesando...' : 'Procesar Venta'}
                </button>
              </div>
            </div>
          </>
        )}

        {viewMode === 'RETURNS' && (
           <div className="flex-1 p-8 overflow-y-auto">
             <div className="max-w-4xl mx-auto bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
                <div className="bg-slate-800 text-white p-6 flex justify-between items-center">
                    <div>
                        <h2 className="text-2xl font-bold flex items-center gap-2">
                           <ArrowLeftRight /> Gestión de Devoluciones
                        </h2>
                        <p className="text-slate-400 text-sm">Busque la venta por ID o IMEI para procesar devolución.</p>
                    </div>
                </div>
                <div className="p-6 space-y-6">
                    <div className="flex gap-4">
                       <input 
                         type="text" 
                         placeholder="Ingrese ID de Venta o IMEI del producto..." 
                         className="flex-1 p-3 border border-gray-300 rounded-lg outline-none focus:border-movilnet-blue"
                         value={returnSearch}
                         onChange={(e) => setReturnSearch(e.target.value)}
                       />
                       <button 
                         onClick={handleSearchForReturn}
                         className="bg-movilnet-blue text-white px-6 py-3 rounded-lg font-bold hover:bg-blue-700 transition">
                         {isProcessing ? <RefreshCw className="animate-spin" size={16} /> : "Buscar"}
                       </button>
                    </div>

                    {foundSaleForReturn && (
                        <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 animate-fade-in">
                            <div className="flex justify-between mb-4 pb-4 border-b border-gray-200">
                                <div>
                                    <h3 className="font-bold text-lg text-gray-800">Venta #{foundSaleForReturn.id}</h3>
                                    <p className="text-sm text-gray-500">{new Date(foundSaleForReturn.date).toLocaleString()}</p>
                                </div>
                                <div className="text-right">
                                    <p className="font-bold">{foundSaleForReturn.client.name}</p>
                                    <p className="text-sm text-gray-500">{foundSaleForReturn.client.cedula}</p>
                                </div>
                            </div>
                            
                            <h4 className="font-bold text-sm text-gray-600 uppercase mb-2">Productos en la Venta</h4>
                            <div className="space-y-2 mb-6">
                                {foundSaleForReturn.items.map((item, idx) => (
                                    <div key={idx} className="flex justify-between items-center bg-white p-3 rounded border border-gray-200">
                                        <div>
                                            <p className="font-bold">{item.name}</p>
                                            <p className="text-xs text-gray-500">{item.imei}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-sm">Cant: {item.quantity}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="space-y-2">
                                <label className="block text-sm font-bold text-gray-700">Motivo de Devolución</label>
                                <textarea 
                                    className="w-full border border-gray-300 rounded p-2 text-sm h-24"
                                    placeholder="Indique la causa (ej. Defecto de fábrica, cambio de modelo...)"
                                    value={returnReason}
                                    onChange={(e) => setReturnReason(e.target.value)}
                                ></textarea>
                            </div>

                            <div className="mt-6 flex justify-end gap-3">
                                <button 
                                  onClick={() => setFoundSaleForReturn(null)}
                                  className="px-4 py-2 text-gray-600 hover:text-gray-800">
                                    Cancelar
                                </button>
                                <button 
                                  onClick={processReturn}
                                  disabled={isProcessing}
                                  className="px-6 py-2 bg-red-600 text-white rounded font-bold hover:bg-red-700 transition flex items-center gap-2">
                                    {isProcessing ? <RefreshCw className="animate-spin" size={16} /> : <ArrowLeftRight size={16} />}
                                    Procesar Devolución
                                </button>
                            </div>
                        </div>
                    )}
                </div>
             </div>
           </div>
        )}

      </main>

      {/* Success Modal (Existing POS) */}
      {lastSale && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-bounce-in">
             <div className="bg-green-500 p-6 text-center text-white">
                <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-4">
                   <FileText size={32} />
                </div>
                <h2 className="text-2xl font-bold">¡Venta Registrada!</h2>
                <p className="opacity-90">ID: {lastSale.id}</p>
             </div>
             <div className="p-6 space-y-4">
               <p className="text-gray-600 text-center text-sm">
                 La venta se ha guardado correctamente. Seleccione una acción:
               </p>
               <button 
                 onClick={handleDownloadPDF}
                 className="w-full py-3 bg-slate-800 text-white rounded-lg flex items-center justify-center gap-2 hover:bg-slate-700"
               >
                 <Printer size={18} /> Descargar PDF
               </button>
               <button 
                 onClick={handleWhatsApp}
                 className="w-full py-3 bg-green-600 text-white rounded-lg flex items-center justify-center gap-2 hover:bg-green-700"
               >
                 <Send size={18} /> Enviar WhatsApp
               </button>
               <button 
                 onClick={() => setLastSale(null)}
                 className="w-full py-3 text-gray-500 text-sm hover:text-gray-800"
               >
                 Cerrar y Nueva Venta
               </button>
             </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;