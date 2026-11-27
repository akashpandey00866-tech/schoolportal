const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const DATA_DIR = path.resolve(__dirname, '../../data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_FILE = path.join(DATA_DIR, 'firestore_local.json');

// In-memory cache synced to local JSON file
let store = {};

function loadStore() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      store = JSON.parse(content);
    } else {
      store = {};
      saveStore();
    }
  } catch (err) {
    console.error('Error loading local DB store:', err);
    store = {};
    // Overwrite corrupted file with empty store to prevent repeat errors
    saveStore();
  }
  try {
    if (fs.existsSync(DB_FILE)) {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      store = JSON.parse(content);
    } else {
      store = {};
      saveStore();
    }
  } catch (err) {
    console.error('Error loading local DB store:', err);
    store = {};
  }
}

function saveStore() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(store, null, 2), 'utf-8');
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
    return new MockQuery(
      this.collectionName,
      this.filters,
      this.orders,
      count
    );
  }

  async get() {
    loadStore();
    const col = store[this.collectionName] || {};
    let items = Object.keys(col).map(id => ({ id, ...col[id] }));

    // Apply filters
    for (const filter of this.filters) {
      items = items.filter(item => {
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

    // Apply ordering
    for (const order of this.orders) {
      items.sort((a, b) => {
        const valA = a[order.field] ?? '';
        const valB = b[order.field] ?? '';
        if (valA < valB) return order.direction === 'desc' ? 1 : -1;
        if (valA > valB) return order.direction === 'desc' ? -1 : 1;
        return 0;
      });
    }

    // Apply limit
    if (this.limitCount !== null) {
      items = items.slice(0, this.limitCount);
    }

    const docSnapshots = items.map(item => {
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
        updatedAt: new Date().toISOString()
      };
    } else {
      store[this.collectionName][this.id] = {
        ...sanitized,
        updatedAt: new Date().toISOString(),
        createdAt: store[this.collectionName][this.id]?.createdAt || new Date().toISOString()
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
      updatedAt: new Date().toISOString()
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

class MockFirestore {
  collection(name) {
    return new MockCollectionReference(name);
  }

  batch() {
    return new MockBatch();
  }

  async runTransaction(updateFunction) {
    return updateFunction({
      get: (ref) => ref.get(),
      set: (ref, data, opts) => ref.set(data, opts),
      update: (ref, data) => ref.update(data),
      delete: (ref) => ref.delete()
    });
  }
}

const localFirestoreInstance = new MockFirestore();

module.exports = {
  localDb: localFirestoreInstance,
  FieldValue: {
    serverTimestamp: () => ({ _isFieldValueServerTimestamp: true }),
    arrayUnion: (...elements) => elements,
    arrayRemove: (...elements) => elements
  },
  resetStore: () => {
    store = {};
    saveStore();
  }
};
