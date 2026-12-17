const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const DEFAULT_DATA_DIR = path.resolve(__dirname, '../../data');
const DEFAULT_DB_FILE = path.join(DEFAULT_DATA_DIR, 'firestore_local.json');

function getDbFilePath() {
  if (process.env.NODE_ENV === 'test' && process.env.LOCAL_DB_FILE) {
    return path.resolve(process.env.LOCAL_DB_FILE);
  }
  return DEFAULT_DB_FILE;
}

// In-memory cache synced to local JSON file
let store = {};

function ensureDir(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadStore() {
  const dbFile = getDbFilePath();
  ensureDir(dbFile);
  try {
    if (fs.existsSync(dbFile)) {
      const content = fs.readFileSync(dbFile, 'utf-8');
      store = content.trim() ? JSON.parse(content) : {};
    } else {
      store = {};
      saveStore();
    }
  } catch (err) {
    console.error('Error loading local DB store:', err);
    // Do NOT overwrite an existing production firestore_local.json if parse fails unexpectedly
    store = {};
  }
}

function saveStore() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Local JSON writes are disabled in production mode. MongoDB Atlas is required.');
  }
  const dbFile = getDbFilePath();
  ensureDir(dbFile);
  try {
    fs.writeFileSync(dbFile, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error saving local DB store:', err);
  }
}

loadStore();

class MockDocumentSnapshot {
  constructor(id, data, exists) {
    this.id = id;
    this._data = data ? JSON.parse(JSON.stringify(data)) : null;
    this.exists = exists;
  }

  data() {
    return this._data;
  }
}

class MockQuerySnapshot {
  constructor(docs) {
    this.docs = docs;
    this.empty = docs.length === 0;
    this.size = docs.length;
  }

  forEach(callback) {
    this.docs.forEach(callback);
  }
}

class MockQuery {
  constructor(collectionName, filters = [], orders = [], limitCount = null) {
    this.collectionName = collectionName;
    this.filters = filters;
    this.orders = orders;
    this.limitCount = limitCount;
  }

  where(field, op, val) {
    return new MockQuery(
      this.collectionName,
      [...this.filters, { field, op, val }],
      this.orders,
      this.limitCount
    );
  }

  orderBy(field, direction = 'asc') {
    return new MockQuery(
      this.collectionName,
      this.filters,
      [...this.orders, { field, direction }],
      this.limitCount
    );
  }

  limit(count) {
    return new MockQuery(this.collectionName, this.filters, this.orders, count);
  }

  async get() {
    loadStore();
    const col = store[this.collectionName] || {};
    let items = Object.keys(col).map((id) => ({ id, ...col[id] }));

    for (const filter of this.filters) {
      items = items.filter((item) => {
        const itemVal = item[filter.field];
        switch (filter.op) {
          case '==':
            return itemVal === filter.val;
          case '!=':
            return itemVal !== filter.val;
          case '>':
            return itemVal > filter.val;
          case '>=':
            return itemVal >= filter.val;
          case '<':
            return itemVal < filter.val;
          case '<=':
            return itemVal <= filter.val;
          case 'array-contains':
            return Array.isArray(itemVal) && itemVal.includes(filter.val);
          case 'in':
            return Array.isArray(filter.val) && filter.val.includes(itemVal);
          default:
            return true;
        }
      });
    }

    for (const order of this.orders) {
      items.sort((a, b) => {
        const valA = a[order.field] ?? '';
        const valB = b[order.field] ?? '';
        if (valA < valB) return order.direction === 'desc' ? 1 : -1;
        if (valA > valB) return order.direction === 'desc' ? -1 : 1;
        return 0;
      });
    }

    if (this.limitCount !== null) {
      items = items.slice(0, this.limitCount);
    }

    const docSnapshots = items.map((item) => {
      const { id, ...data } = item;
      return new MockDocumentSnapshot(id, data, true);
    });

    return new MockQuerySnapshot(docSnapshots);
  }
}

class MockDocumentReference {
  constructor(collectionName, id) {
    this.collectionName = collectionName;
    this.id = id;
  }

  async get() {
    loadStore();
    const col = store[this.collectionName] || {};
    const data = col[this.id];
    if (data !== undefined) {
      return new MockDocumentSnapshot(this.id, data, true);
    }
    return new MockDocumentSnapshot(this.id, null, false);
  }

  async set(data, options = {}) {
    loadStore();
    if (!store[this.collectionName]) {
      store[this.collectionName] = {};
    }
    const sanitized = sanitizeData(data);
    if (options.merge && store[this.collectionName][this.id]) {
      store[this.collectionName][this.id] = {
        ...store[this.collectionName][this.id],
        ...sanitized,
        updatedAt: new Date().toISOString(),
      };
    } else {
      store[this.collectionName][this.id] = {
        ...sanitized,
        updatedAt: new Date().toISOString(),
        createdAt: store[this.collectionName][this.id]?.createdAt || new Date().toISOString(),
      };
    }
    saveStore();
    return { writeTime: new Date() };
  }

  async update(data) {
    loadStore();
    if (!store[this.collectionName] || !store[this.collectionName][this.id]) {
      throw new Error(`Document ${this.id} does not exist in collection ${this.collectionName}`);
    }
    const sanitized = sanitizeData(data);
    store[this.collectionName][this.id] = {
      ...store[this.collectionName][this.id],
      ...sanitized,
      updatedAt: new Date().toISOString(),
    };
    saveStore();
    return { writeTime: new Date() };
  }

  async delete() {
    loadStore();
    if (store[this.collectionName] && store[this.collectionName][this.id]) {
      delete store[this.collectionName][this.id];
      saveStore();
    }
    return { writeTime: new Date() };
  }
}

class MockCollectionReference extends MockQuery {
  constructor(collectionName) {
    super(collectionName);
  }

  doc(id) {
    const docId = id || uuidv4();
    return new MockDocumentReference(this.collectionName, docId);
  }

  async add(data) {
    const id = uuidv4();
    const docRef = this.doc(id);
    await docRef.set(data);
    return docRef;
  }
}

function sanitizeData(obj) {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;
  if (obj._isFieldValueServerTimestamp) return new Date().toISOString();
  if (Array.isArray(obj)) return obj.map(sanitizeData);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = sanitizeData(v);
  }
  return out;
}

class MockBatch {
  constructor() {
    this.ops = [];
  }

  set(docRef, data, options) {
    this.ops.push(() => docRef.set(data, options));
    return this;
  }

  update(docRef, data) {
    this.ops.push(() => docRef.update(data));
    return this;
  }

  delete(docRef) {
    this.ops.push(() => docRef.delete());
    return this;
  }

  async commit() {
    for (const op of this.ops) {
      await op();
    }
    return true;
  }
}

let txMutex = Promise.resolve();

class MockFirestore {
  collection(name) {
    return new MockCollectionReference(name);
  }

  batch() {
    return new MockBatch();
  }

  async runTransaction(updateFunction) {
    // Serialize local transactions and roll back snapshot on error
    const run = async () => {
      loadStore();
      const rollbackSnapshot = JSON.stringify(store);
      try {
        return await updateFunction({
          get: (ref) => ref.get(),
          set: (ref, data, opts) => ref.set(data, opts),
          update: (ref, data) => ref.update(data),
          delete: (ref) => ref.delete(),
        });
      } catch (err) {
        store = JSON.parse(rollbackSnapshot);
        saveStore();
        throw err;
      }
    };

    const next = txMutex.then(run, run);
    txMutex = next.catch(() => {});
    return next;
  }
}

const localFirestoreInstance = new MockFirestore();

module.exports = {
  localDb: localFirestoreInstance,
  getDbFilePath,
  FieldValue: {
    serverTimestamp: () => ({ _isFieldValueServerTimestamp: true }),
    arrayUnion: (...elements) => elements,
    arrayRemove: (...elements) => elements,
  },
  resetStore: () => {
    // Protect production firestore_local.json outside explicit test/isolated contexts
    if (process.env.NODE_ENV !== 'test' && !process.env.ALLOW_DESTRUCTIVE_RESET) {
      throw new Error('resetStore() is blocked to protect firestore_local.json.');
    }
    store = {};
    saveStore();
  },
};
