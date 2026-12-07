const mongoose = require('mongoose');
const uri = 'mongodb+srv://Akashpandey1:RtSqVKWcLzV84fZ4@schoolportal-staging.muczxzh.mongodb.net/schoolportal_staging?retryWrites=true&w=majority';

async function test() {
  try {
    await mongoose.connect(uri, {
      dbName: 'schoolportal_staging',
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