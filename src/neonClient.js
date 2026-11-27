class QueryBuilder {
  constructor(table) {
    this.table = table;
    this.type = 'select'; // 'select' | 'insert' | 'update' | 'delete'
    this.selectFields = '*';
    this.insertValues = null;
    this.updateValues = null;
    this.filters = [];
    this.orders = [];
    this.limitCount = null;
    this.isReturning = false;
  }

  select(fields = '*') {
    this.selectFields = fields;
    if (this.type === 'insert' || this.type === 'update') {
      this.isReturning = true;
    } else {
      this.type = 'select';
    }
    return this;
  }

  insert(values) {
    this.type = 'insert';
    this.insertValues = Array.isArray(values) ? values : [values];
    return this;
  }

  update(values) {
    this.type = 'update';
    this.updateValues = values;
    return this;
  }

  delete() {
    this.type = 'delete';
    return this;
  }

  eq(column, value) {
    const col = column === 'receipt_id' ? 'invoice_number' : column;
    this.filters.push({ type: 'eq', col, value });
    return this;
  }

  is(column, value) {
    const col = column === 'receipt_id' ? 'invoice_number' : column;
    if (value === null) {
      this.filters.push({ type: 'is_null', col });
    } else {
      this.filters.push({ type: 'eq', col, value });
    }
    return this;
  }

  in(column, values) {
    const col = column === 'receipt_id' ? 'invoice_number' : column;
    this.filters.push({ type: 'in', col, values: Array.from(values) });
    return this;
  }

  ilike(column, value) {
    const col = column === 'receipt_id' ? 'invoice_number' : column;
    this.filters.push({ type: 'ilike', col, value });
    return this;
  }

  or(orCondition) {
    const parts = orCondition.split(',').map(p => p.trim());
    const conditions = [];
    for (const part of parts) {
      const match = part.match(/^([^.]+)\.([^.]+)\.(.*)$/);
      if (match) {
        let [, col, op, val] = match;
        if (col === 'receipt_id') col = 'invoice_number';
        conditions.push({ col, op, val });
      }
    }
    this.filters.push({ type: 'or_group', conditions });
    return this;
  }

  order(column, options = {}) {
    const ascending = options.ascending !== false;
    this.orders.push({ column, ascending });
    return this;
  }

  limit(count) {
    this.limitCount = count;
    return this;
  }

  async execute() {
    try {
      const response = await fetch('/api/db', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          table: this.table,
          type: this.type,
          selectFields: this.selectFields,
          insertValues: this.insertValues,
          updateValues: this.updateValues,
          filters: this.filters,
          orders: this.orders,
          limitCount: this.limitCount
        })
      });

      const result = await response.json();
      if (!response.ok || result?.error) {
        const err = new Error(result?.error?.message || `HTTP ${response.status}`);
        console.error('Neon Query Error:', err);
        return { data: null, error: err };
      }

      return result;
    } catch (err) {
      console.error('Neon Query Error:', err);
      return { data: null, error: err };
    }
  }

  then(onFulfilled, onRejected) {
    return this.execute().then(onFulfilled, onRejected);
  }

  catch(onRejected) {
    return this.execute().catch(onRejected);
  }
}

export const neonClient = {
  from(table) {
    return new QueryBuilder(table);
  }
};

export default neonClient;
