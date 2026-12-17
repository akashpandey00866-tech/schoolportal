const mongoose = require('mongoose');
require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });

const uri = process.env.MONGODB_URI;

if (!uri) {
  console.error('MONGODB_URI is not set in environment variables');
  process.exit(1);
}

async function test() {
  try {
    await mongoose.connect(uri, {
      dbName: process.env.MONGODB_DB_NAME || 'schoolportal_staging',
      serverSelectionTimeoutMS: 8000,
    });
    console.log('Connected successfully!');
    console.log('Database:', mongoose.connection.db.databaseName);
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log('Collections:', collections.map(c => c.name));
    process.exit(0);
  } catch (err) {
    console.error('Connection failed:', err.message);
    console.error('Error code:', err.code);
    console.error('Error name:', err.name);
    process.exit(1);
  }
}
test();