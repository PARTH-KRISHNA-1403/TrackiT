import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { LineChart as ChartIcon, Calendar, MapPin, ChevronRight, ReceiptText } from 'lucide-react';
import { neonClient } from '../neonClient';
import { formatCurrency } from '../utils/formatters';

export default function ItemHistory({ item, onReceiptClick }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const formatQuantityDisplay = (qty, sizeVal, sizeU) => {
    const rawQty = parseFloat(qty || 0);
    const formattedQty = isNaN(rawQty) ? '0' : (rawQty % 1 === 0 ? String(Math.round(rawQty)) : String(rawQty));
    const cleanUnit = (sizeU || '').trim();
    const cleanSize = sizeVal !== undefined && sizeVal !== null ? String(sizeVal).trim() : '';

    if (cleanSize && cleanUnit) {
      const lower = cleanUnit.toLowerCase();
      if ((lower.startsWith('pc') || lower.startsWith('unit')) && cleanSize === '1') {
        return `${formattedQty} ${cleanUnit}`;
      }
      const isCompactUnit = /^(g|kg|l|ml)$/i.test(cleanUnit);
      const sizeStr = isCompactUnit ? `${cleanSize}${cleanUnit}` : `${cleanSize} ${cleanUnit}`;
      return `${formattedQty} × ${sizeStr}`;
    }

    if (cleanSize) {
      return `${formattedQty} × ${cleanSize}`;
    }

    if (cleanUnit) {
      return `${formattedQty} ${cleanUnit}`;
    }

    return `${formattedQty} unit`;
  };

  const formatRateUnit = (sizeVal, sizeU) => {
    const cleanUnit = (sizeU || '').trim();
    const cleanSize = sizeVal !== undefined && sizeVal !== null ? String(sizeVal).trim() : '';

    if (cleanSize && cleanUnit) {
      const lower = cleanUnit.toLowerCase();
      if ((lower.startsWith('pc') || lower.startsWith('unit')) && cleanSize === '1') {
        return cleanUnit;
      }
      const isCompactUnit = /^(g|kg|l|ml)$/i.test(cleanUnit);
      return isCompactUnit ? `${cleanSize}${cleanUnit}` : `${cleanSize} ${cleanUnit}`;
    }

    if (cleanSize) return cleanSize;
    if (cleanUnit) return cleanUnit;
    return 'unit';
  };

  useEffect(() => {
    if (item) {
      neonClient
        .from('purchases')
        .select('*, item_list (name, category, size_unit, size_qty, qr_id)')
        .eq('item_id', item.item_id)
        .order('purchase_date', { ascending: true })
        .then(({ data }) => {
          if (data) {
            const formatted = data.map(d => {
              const itemObj = d.item_list || {};
              const rawSize = itemObj.size_qty !== undefined && itemObj.size_qty !== null ? itemObj.size_qty : item.size_value;
              const rawUnit = itemObj.size_unit || item.size_unit || item.default_unit;
              return {
                id: d.id,
                date: new Date(d.purchase_date).toLocaleDateString('en-GB'),
                rawDate: d.purchase_date,
                price: parseFloat(d.unit_price !== undefined && d.unit_price !== null ? d.unit_price : d.price_per_unit),
                source: d.source_name || d.source,
                receiptId: d.invoice_number || d.receipt_id,
                quantity: parseFloat(d.quantity),
                totalAmount: parseFloat(d.total_amount),
                sizeValue: rawSize !== undefined && rawSize !== null ? String(rawSize) : '',
                sizeUnit: rawUnit || ''
              };
            });
            setHistory(formatted);
          }
          setLoading(false);
        });
    }
  }, [item]);

  if (!item) return null;

  return (
    <div className="glass-card animate-fade-in">
      <div className="flex-between" style={{ marginBottom: '1.5rem' }}>
        <h2><ChartIcon size={24} style={{ verticalAlign: 'middle', marginRight: '8px' }} /> Price History: {item.item_name}</h2>
        <span className="price-badge">{item.category}</span>
      </div>

      {loading ? (
        <p>Loading history...</p>
      ) : (
        <>
          <div style={{ height: '300px', width: '100%', marginBottom: '2rem' }}>
            {history.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                  <XAxis dataKey="date" stroke="#94a3b8" />
                  <YAxis stroke="#94a3b8" />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)', borderRadius: '8px', color: 'var(--text-main)' }}
                    itemStyle={{ color: 'var(--primary)' }}
                    formatter={(value, name, props) => [`₹${formatCurrency(value)}`, `Source: ${props.payload.source || 'General'}`]}
                  />
                  <Line type="monotone" dataKey="price" stroke="var(--primary)" strokeWidth={3} activeDot={{ r: 8 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p>No price history available.</p>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ margin: 0 }}>Recent Purchases</h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: '500' }}>
              <ReceiptText size={14} /> Click entry to view invoice
            </span>
          </div>

          <div className="purchase-list">
            {history.slice().reverse().slice(0, 10).map((h, idx) => {
              const rowSizeVal = h.sizeValue || item.size_value;
              const rowSizeUnit = h.sizeUnit || item.size_unit || item.default_unit;

              return (
                <div
                  key={h.id || idx}
                  className="purchase-item receipt-item invoice-card-row"
                  style={{
                    cursor: 'pointer',
                    padding: '0.85rem 1rem',
                    marginBottom: '0.65rem',
                    transition: 'all 0.2s ease'
                  }}
                  onClick={() => onReceiptClick && onReceiptClick({
                    id: h.id,
                    receiptId: h.receiptId,
                    rawDate: h.rawDate,
                    date: h.rawDate || h.date,
                    source: h.source,
                    totalAmount: h.totalAmount,
                    price: h.price,
                    quantity: h.quantity,
                    item_name: item.item_name || item.name,
                    category: item.category,
                    size_value: rowSizeVal,
                    size_unit: rowSizeUnit
                  })}
                  title="Click to view full invoice"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '1rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <Calendar size={14} style={{ color: 'var(--text-muted)' }} /> {h.date}
                        </span>
                        {h.receiptId && (
                          <span style={{ fontSize: '0.75rem', padding: '2px 8px', background: 'var(--primary-badge-bg)', color: 'var(--primary)', borderRadius: '6px', fontWeight: 'bold' }}>
                            #{h.receiptId}
                          </span>
                        )}
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: '4px' }}>
                        <MapPin size={12} style={{ marginRight: '4px', verticalAlign: 'middle' }} /> {h.source || 'General'}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexShrink: 0 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                        <span style={{ color: 'var(--secondary)', fontWeight: 'bold', fontSize: '1.05rem' }}>
                          {formatQuantityDisplay(h.quantity, rowSizeVal, rowSizeUnit)}
                        </span>
                        <span style={{ fontWeight: '800', fontSize: '1.1rem', color: 'var(--text-main)' }}>
                          {parseFloat(h.totalAmount || 0) > 0 ? `₹${formatCurrency(h.totalAmount)}` : '—'}
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginTop: '3px' }}>
                        {parseFloat(h.price || 0) > 0 ? `₹${formatCurrency(h.price)} / ${formatRateUnit(rowSizeVal, rowSizeUnit)}` : '—'}
                      </div>
                    </div>
                    <ChevronRight size={18} className="invoice-chevron" style={{ color: 'var(--primary)' }} />
                  </div>
                </div>
              );
            })}
            {history.length === 0 && (
              <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1rem' }}>No purchase history recorded yet.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
