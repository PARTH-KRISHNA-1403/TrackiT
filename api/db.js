import { neon } from '@neondatabase/serverless';

const ALLOWED_TABLES = new Set(['purchases', 'item_list', 'items']);
const SAFE_IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)?$/;

function assertSafeIdent(name, label = 'identifier') {
  if (typeof name !== 'string' || !SAFE_IDENT_RE.test(name)) {
    throw new Error(`Invalid ${label}: ${String(name)}`);
  }
  return name;
}

function getSqlClient() {
  const dbUrl =
    process.env.DATABASE_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.VITE_NEON_DATABASE_URL ||
    process.env.POSTGRES_URL;

  if (!dbUrl) {
    throw new Error('Missing DATABASE_URL environment variable on server.');
  }
  return neon(dbUrl);
}

function normalizeFilterCol(col) {
  return col === 'receipt_id' ? 'invoice_number' : col;
}

async function executeSelect(sql, payload) {
  const { table, selectFields = '*', filters = [], orders = [], limitCount = null } = payload;
  const isPurchasesJoin = table === 'purchases' && typeof selectFields === 'string' && selectFields.includes('item_list');
  const params = [];
  let pIdx = 1;

  let joinNeeded = isPurchasesJoin;
  if (table === 'purchases' && filters.some(f => f.col === 'item_name')) {
    joinNeeded = true;
  }

  let sqlText;
  if (isPurchasesJoin) {
    sqlText = `
      SELECT 
        p.id, 
        p.purchase_date::text AS purchase_date, 
        p.source_name, 
        p.invoice_number, 
        p.item_id, 
        p.unit_price, 
        p.quantity, 
        p.total_amount,
        json_build_object(
          'id', i.id,
          'name', i.name,
          'category', i.category,
          'size_unit', i.size_unit,
          'size_qty', i.size_qty,
          'qr_id', i.qr_id
        ) AS item_list
      FROM purchases p
      LEFT JOIN item_list i ON p.item_id = i.id
    `;
  } else if (table === 'purchases') {
    sqlText = `
      SELECT 
        p.id, 
        p.purchase_date::text AS purchase_date, 
        p.source_name, 
        p.invoice_number, 
        p.item_id, 
        p.unit_price, 
        p.quantity, 
        p.total_amount
      FROM purchases p
      ${joinNeeded ? 'LEFT JOIN item_list i ON p.item_id = i.id' : ''}
    `;
  } else {
    let fields = '*';
    if (selectFields && selectFields !== '*') {
      fields = selectFields
        .split(',')
        .map(f => assertSafeIdent(f.trim(), 'column'))
        .join(', ');
    }
    sqlText = `SELECT ${fields} FROM ${table}`;
  }

  const whereClauses = [];
  for (const f of filters) {
    if (f.type === 'or_group') {
      const orClauses = [];
      for (const cond of f.conditions || []) {
        const rawCol = assertSafeIdent(normalizeFilterCol(cond.col), 'column');
        const colName = joinNeeded ? (rawCol.includes('.') ? rawCol : `p.${rawCol}`) : rawCol;
        if (cond.op === 'eq') {
          orClauses.push(`${colName} = $${pIdx++}`);
          params.push(cond.val);
        }
      }
      if (orClauses.length > 0) {
        whereClauses.push(`(${orClauses.join(' OR ')})`);
      }
      continue;
    }

    const rawCol = assertSafeIdent(normalizeFilterCol(f.col), 'column');
    const prefix = joinNeeded
      ? (rawCol === 'item_name' ? 'i.name' : (rawCol.includes('.') ? rawCol : `p.${rawCol}`))
      : rawCol;

    if (f.type === 'eq') {
      whereClauses.push(`${prefix} = $${pIdx++}`);
      params.push(f.value);
    } else if (f.type === 'is_null') {
      whereClauses.push(`${prefix} IS NULL`);
    } else if (f.type === 'in') {
      whereClauses.push(`${prefix} = ANY($${pIdx++})`);
      params.push(Array.isArray(f.values) ? f.values : []);
    } else if (f.type === 'ilike') {
      whereClauses.push(`${prefix} ILIKE $${pIdx++}`);
      params.push(f.value);
    }
  }

  if (whereClauses.length > 0) {
    sqlText += ` WHERE ${whereClauses.join(' AND ')}`;
  }

  if (orders.length > 0) {
    const orderClauses = orders.map(o => {
      const safeCol = assertSafeIdent(o.column, 'order column');
      const col = joinNeeded ? (safeCol.includes('.') ? safeCol : `p.${safeCol}`) : safeCol;
      return `${col} ${o.ascending ? 'ASC' : 'DESC'}`;
    });
    sqlText += ` ORDER BY ${orderClauses.join(', ')}`;
  }

  if (limitCount !== null && limitCount !== undefined) {
    const limit = parseInt(limitCount, 10);
    if (!Number.isNaN(limit) && limit >= 0) {
      sqlText += ` LIMIT ${limit}`;
    }
  }

  const rows = await sql.query(sqlText, params);
  return { data: rows, error: null };
}

async function executeInsert(sql, payload) {
  const { table, insertValues } = payload;
  if (!insertValues || insertValues.length === 0) {
    return { data: [], error: null };
  }

  const insertedRows = [];
  for (const row of insertValues) {
    const cols = [];
    const vals = [];
    const placeholders = [];
    let idx = 1;

    for (const [k, v] of Object.entries(row)) {
      let col = k;
      if (table === 'purchases') {
        if (k === 'receipt_id') col = 'invoice_number';
        if (k === 'price_per_unit') col = 'unit_price';
        if (k === 'source') col = 'source_name';
        if (!['purchase_date', 'source_name', 'invoice_number', 'item_id', 'unit_price', 'quantity', 'total_amount'].includes(col)) {
          continue;
        }
      } else if (table === 'item_list') {
        if (k === 'sizeValue') col = 'size_qty';
        if (k === 'sizeUnit') col = 'size_unit';
        if (k === 'itemName') col = 'name';
        if (!['name', 'category', 'size_unit', 'size_qty', 'qr_id'].includes(col)) {
          continue;
        }
      }

      cols.push(assertSafeIdent(col, 'column'));
      vals.push(v);
      placeholders.push(`$${idx++}`);
    }

    const sqlText = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`;
    const res = await sql.query(sqlText, vals);
    if (res && res.length > 0) {
      insertedRows.push(res[0]);
    }
  }

  return { data: insertedRows, error: null };
}

async function executeUpdate(sql, payload) {
  const { table, updateValues, filters = [] } = payload;
  if (!updateValues) return { data: null, error: null };

  const cols = [];
  const vals = [];
  let idx = 1;

  for (const [k, v] of Object.entries(updateValues)) {
    let col = k;
    if (table === 'purchases') {
      if (k === 'receipt_id') col = 'invoice_number';
      if (k === 'price_per_unit') col = 'unit_price';
      if (k === 'source') col = 'source_name';
      if (!['purchase_date', 'source_name', 'invoice_number', 'item_id', 'unit_price', 'quantity', 'total_amount'].includes(col)) {
        continue;
      }
    } else if (table === 'item_list') {
      if (k === 'sizeValue' || k === 'size_value') col = 'size_qty';
      if (k === 'sizeUnit') col = 'size_unit';
      if (k === 'itemName') col = 'name';
      if (!['name', 'category', 'size_unit', 'size_qty', 'qr_id'].includes(col)) {
        continue;
      }
    }

    cols.push(`${assertSafeIdent(col, 'column')} = $${idx++}`);
    vals.push(v);
  }

  if (cols.length === 0) {
    return { data: [], error: null };
  }

  let sqlText = `UPDATE ${table} SET ${cols.join(', ')}`;
  const whereClauses = [];
  for (const f of filters) {
    if (f.type === 'eq') {
      const col = assertSafeIdent(normalizeFilterCol(f.col), 'column');
      whereClauses.push(`${col} = $${idx++}`);
      vals.push(f.value);
    }
  }

  if (whereClauses.length > 0) {
    sqlText += ` WHERE ${whereClauses.join(' AND ')}`;
  }
  sqlText += ' RETURNING *';

  const res = await sql.query(sqlText, vals);
  return { data: res, error: null };
}

async function executeDelete(sql, payload) {
  const { table, filters = [] } = payload;
  let sqlText = `DELETE FROM ${table}`;
  const whereClauses = [];
  const vals = [];
  let idx = 1;

  for (const f of filters) {
    if (f.type === 'eq') {
      const col = assertSafeIdent(normalizeFilterCol(f.col), 'column');
      whereClauses.push(`${col} = $${idx++}`);
      vals.push(f.value);
    } else if (f.type === 'in') {
      const col = assertSafeIdent(normalizeFilterCol(f.col), 'column');
      whereClauses.push(`${col} = ANY($${idx++})`);
      vals.push(Array.isArray(f.values) ? f.values : []);
    } else if (f.type === 'or_group') {
      const orClauses = [];
      for (const cond of f.conditions || []) {
        if (cond.op === 'eq') {
          const col = assertSafeIdent(normalizeFilterCol(cond.col), 'column');
          orClauses.push(`${col} = $${idx++}`);
          vals.push(cond.val);
        }
      }
      if (orClauses.length > 0) {
        whereClauses.push(`(${orClauses.join(' OR ')})`);
      }
    }
  }

  if (whereClauses.length > 0) {
    sqlText += ` WHERE ${whereClauses.join(' AND ')}`;
  }

  await sql.query(sqlText, vals);
  return { data: null, error: null };
}

export async function runDbQuery(payload) {
  const { table, type } = payload || {};
  if (!ALLOWED_TABLES.has(table)) {
    throw new Error(`Invalid table: ${String(table)}`);
  }

  const sql = getSqlClient();
  if (type === 'select') return executeSelect(sql, payload);
  if (type === 'insert') return executeInsert(sql, payload);
  if (type === 'update') return executeUpdate(sql, payload);
  if (type === 'delete') return executeDelete(sql, payload);

  throw new Error(`Unsupported query type: ${String(type)}`);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ data: null, error: { message: 'Method not allowed' } }));
    return;
  }

  try {
    const payload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const result = await runDbQuery(payload);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(result));
  } catch (err) {
    console.error('API DB Error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        data: null,
        error: { message: err?.message || 'Database query failed' }
      })
    );
  }
}
