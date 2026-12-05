const fs = require('fs');
const content = fs.readFileSync('src/controllers/feePaymentController.js', 'utf8');

// Get the exact section from the file
const startIdx = content.indexOf("    let q = db.collection(COLLECTIONS.FEE_PAYMENTS);");
if (startIdx === -1) {
  console.log('Start marker not found');
  process.exit(1);
}

const endIdx = content.indexOf("  }\n}  \n\n", startIdx);
if (endIdx === -1) {
  console.log('End marker not found');
  process.exit(1);
}

const actualSection = content.substring(startIdx, endIdx + "  }\n}".length);

console.log('Actual section length:', actualSection.length);
console.log('--- Actual Section ---');
console.log(actualSection);
console.log('--- End ---');